import { Rng } from "../core/rng";
import type { GameStore } from "../stores/gameStore";
import type { CityLayout } from "../world/city/layout";
import type { SidewalkGraph } from "../world/city/navigation";
import type { GameWorld } from "../world/GameWorld";
import { missionDefinitions, type MissionDef } from "./definitions";
import type { MissionId, MissionView, Objective } from "./types";

/** Race: on foot this long and the race is lost. */
const OUT_OF_VEHICLE_LIMIT = 6;
/** Completed/failed panels close themselves after this long. */
const RESULT_SECONDS = 8;
/** Larger pickup radius in a car (the body is bigger than a person). */
const VEHICLE_REACH_BONUS = 1.5;
/** In a car, a start marker opens once you've pulled in and (nearly) stopped. */
const STOP_SPEED = 2;

interface Runtime {
  def: MissionDef;
  objectives: Objective[];
  index: number;
  timeLeft: number;
  elapsed: number;
  outOfVehicle: number;
}

export type MissionPanel = "briefing" | "result" | null;

/**
 * Mission flow: start markers → briefing → active (objectives, timer) →
 * completed / failed → replay or free roam. Pure logic, stepped at the
 * physics rate; the HUD reads the view it publishes to the Zustand store.
 */
export class MissionManager {
  readonly defs: MissionDef[];
  private runtime: Runtime | null = null;
  /** Markers the player declined; they reopen after leaving the zone. */
  private readonly dismissed = new Set<MissionId>();
  private resultTimer = 0;
  private attempt = 0;
  /** Bumps when targets change, so the 3D markers know to rebuild. */
  version = 0;
  /** Contextual hint for the HUD prompt (e.g. "stop here" in a marker). */
  hint: string | null = null;
  private enabled = true;

  constructor(
    private readonly world: GameWorld,
    private readonly store: GameStore,
    private readonly layout: CityLayout,
    private readonly graph: SidewalkGraph,
    private readonly seed: number,
  ) {
    this.defs = missionDefinitions(layout);
  }

  /** Which modal panel needs the E/Q keys right now. */
  get panel(): MissionPanel {
    const m = this.store.getState().mission;
    if (!m) return null;
    if (m.status === "briefing") return "briefing";
    if (m.status === "completed" || m.status === "failed") return "result";
    return null;
  }

  get active() {
    return this.runtime;
  }

  /** Switch missions off (markers and triggers), e.g. for free-roam tests. */
  setEnabled(on: boolean) {
    this.enabled = on;
    if (!on) {
      this.runtime = null;
      this.hint = null;
      this.version++;
      this.close();
    }
  }

  /** Start markers shown in the world while no mission is running. */
  get startMarkers() {
    return this.runtime || !this.enabled ? [] : this.defs;
  }

  update(dt: number) {
    if (!this.enabled) return;
    const state = this.store.getState();
    if (state.missionRequest) {
      const request = state.missionRequest;
      state.requestMission(null);
      if (request === "abandon") this.abandon();
      else if (state.mission) this.restart(state.mission.id);
    }
    const view = this.store.getState().mission;

    if (!this.runtime) {
      if (view && (view.status === "completed" || view.status === "failed")) {
        this.resultTimer -= dt;
        if (this.resultTimer <= 0) this.close();
      }
      this.checkStartMarkers();
      return;
    }

    const r = this.runtime;
    r.elapsed += dt;
    r.timeLeft = Math.max(0, r.timeLeft - dt);

    if (r.def.needsVehicle) {
      r.outOfVehicle = this.world.player.driving ? 0 : r.outOfVehicle + dt;
      if (r.outOfVehicle > OUT_OF_VEHICLE_LIMIT) return this.fail("You left your vehicle.");
    }
    if (r.timeLeft <= 0) return this.fail("Out of time.");

    this.checkObjective(r);
    if (this.runtime) this.publishLive();
  }

  /** E while a panel is open: start from the briefing, or replay a finished mission. */
  confirm() {
    const view = this.store.getState().mission;
    if (!view) return;
    if (view.status === "briefing") this.start(view.id);
    else if (view.status === "completed" || view.status === "failed") this.restart(view.id);
  }

  /** Q while a panel is open: decline the briefing / close the result. */
  dismiss() {
    const view = this.store.getState().mission;
    if (!view) return;
    if (view.status === "briefing") this.dismissed.add(view.id);
    this.close();
  }

  /** Give up the running mission (pause menu). */
  abandon() {
    if (!this.runtime) return;
    this.runtime = null;
    this.version++;
    this.close();
  }

  /**
   * Start a mission again from its marker, with fresh objective positions.
   * Race restarts put the player's car back on the start line.
   */
  restart(id: MissionId = this.store.getState().mission?.id ?? "courier") {
    const def = this.def(id);
    if (def.needsVehicle && !this.world.player.driving) {
      // Can't race on foot: show the briefing (with its requirement) instead.
      this.runtime = null;
      this.version++;
      this.openBriefing(def);
      return;
    }
    if (def.needsVehicle) this.world.player.driving!.controller.place(def.start.x, def.start.z, def.start.heading);
    this.start(id);
  }

  start(id: MissionId) {
    const def = this.def(id);
    if (def.needsVehicle && !this.world.player.driving) return;
    this.attempt++;
    const rng = new Rng(this.seed ^ (this.attempt * 7919));
    this.runtime = {
      def,
      objectives: def.build({ graph: this.graph, layout: this.layout, rng }),
      index: 0,
      timeLeft: def.timeLimit,
      elapsed: 0,
      outOfVehicle: 0,
    };
    this.dismissed.clear();
    this.version++;
    this.store.getState().setMission({ ...this.baseView(def), status: "active" });
    this.publishLive(true);
  }

  // ── Internals ────────────────────────────────────────────────────────────

  private def(id: MissionId) {
    return this.defs.find((d) => d.id === id)!;
  }

  private checkStartMarkers() {
    const state = this.store.getState();
    const p = this.world.player.position;
    const driving = this.world.player.driving;
    this.hint = null;
    for (const def of this.defs) {
      const inside = Math.hypot(p.x - def.start.x, p.z - def.start.z) < def.startRadius + (driving ? 2 : 0);
      if (!inside) {
        this.dismissed.delete(def.id);
        continue;
      }
      if (state.mission || state.dialogue || this.dismissed.has(def.id)) continue;
      if (def.needsVehicle && !driving) {
        this.hint = `${def.title}: vehicle required`;
        continue;
      }
      // Driving through a marker shouldn't ambush you: pull in and stop.
      if (driving && Math.abs(driving.controller.speed) > STOP_SPEED) {
        this.hint = `Stop here to view: ${def.title}`;
        continue;
      }
      this.openBriefing(def);
    }
  }

  private openBriefing(def: MissionDef) {
    this.store.getState().setMission({ ...this.baseView(def), status: "briefing" });
  }

  private close() {
    this.store.getState().setMission(null);
  }

  private checkObjective(r: Runtime) {
    const obj = r.objectives[r.index];
    const p = this.world.player.position;
    const reach = this.world.player.driving ? VEHICLE_REACH_BONUS : 0;

    if (obj.kind === "reach") {
      if (Math.hypot(p.x - obj.x, p.z - obj.z) < obj.radius + reach) this.advance(r);
      return;
    }
    let changed = false;
    for (const item of obj.items) {
      if (!item.taken && Math.hypot(p.x - item.x, p.z - item.z) < obj.radius + reach && Math.abs(p.y - item.y) < 3) {
        item.taken = true;
        changed = true;
      }
    }
    if (changed) {
      this.version++;
      if (obj.items.every((i) => i.taken)) this.advance(r);
    }
  }

  private advance(r: Runtime) {
    r.index++;
    this.version++;
    if (r.index >= r.objectives.length) this.complete(r);
  }

  private complete(r: Runtime) {
    const bonus = Math.floor(r.timeLeft) * r.def.timeBonus;
    const reward = r.def.baseReward + bonus;
    const state = this.store.getState();
    state.earn(reward);
    state.recordCompletion(r.def.id, r.elapsed);
    this.runtime = null;
    this.version++;
    this.resultTimer = RESULT_SECONDS;
    state.patchMission({
      status: "completed",
      timeLeft: r.timeLeft,
      distance: null,
      result: {
        reward,
        message: `${formatTime(r.elapsed)} · $${r.def.baseReward} + $${bonus} time bonus`,
      },
    });
  }

  private fail(reason: string) {
    this.runtime = null;
    this.version++;
    this.resultTimer = RESULT_SECONDS;
    this.store.getState().patchMission({ status: "failed", timeLeft: 0, distance: null, result: { reward: 0, message: reason } });
  }

  private baseView(def: MissionDef): MissionView {
    return {
      id: def.id,
      type: def.type,
      title: def.title,
      description: def.description,
      briefing: def.briefing,
      requirement: def.requirement,
      status: "briefing",
      objective: def.briefing[0],
      progress: null,
      timeLimit: def.timeLimit,
      timeLeft: def.timeLimit,
      reward: def.baseReward,
      distance: null,
      bearing: 0,
      result: null,
    };
  }

  /** Objective text, progress, timer and guidance — only written when they change. */
  private publishLive(force = false) {
    const r = this.runtime!;
    const obj = r.objectives[r.index];
    const p = this.world.player.position;

    // Nearest open target for guidance.
    let target: { x: number; z: number };
    let progress: MissionView["progress"];
    if (obj.kind === "collect") {
      const open = obj.items.filter((i) => !i.taken);
      target = open.reduce((a, b) => (Math.hypot(a.x - p.x, a.z - p.z) < Math.hypot(b.x - p.x, b.z - p.z) ? a : b));
      progress = { current: obj.items.length - open.length, total: obj.items.length, label: "Shards" };
    } else {
      target = obj;
      const checkpoints = r.objectives.filter((o) => o.kind === "reach" && o.marker === "checkpoint").length;
      progress = checkpoints
        ? { current: r.index, total: checkpoints, label: "Checkpoints" }
        : { current: r.index, total: r.objectives.length, label: "Stages" };
    }

    const dx = target.x - p.x;
    const dz = target.z - p.z;
    const distance = Math.round(Math.hypot(dx, dz));
    // Screen bearing: 0 = straight ahead, clockwise positive.
    let rel = Math.atan2(dx, dz) - this.world.view.yaw;
    rel = Math.atan2(Math.sin(rel), Math.cos(rel));
    const bearing = Math.round(-rel / 0.05) * 0.05;
    const timeLeft = Math.ceil(r.timeLeft * 10) / 10;

    let objective = obj.label;
    if (r.def.needsVehicle && r.outOfVehicle > 0) objective = `Get back in a vehicle! (${Math.ceil(OUT_OF_VEHICLE_LIMIT - r.outOfVehicle)}s)`;

    const view = this.store.getState().mission;
    if (
      force ||
      !view ||
      view.objective !== objective ||
      view.timeLeft !== timeLeft ||
      view.distance !== distance ||
      view.bearing !== bearing ||
      view.progress?.current !== progress?.current
    ) {
      this.store.getState().patchMission({ objective, timeLeft, distance, bearing, progress });
    }
  }
}

export function formatTime(seconds: number) {
  const s = Math.max(0, seconds);
  const m = Math.floor(s / 60);
  return `${m}:${(s % 60).toFixed(1).padStart(4, "0")}`;
}
