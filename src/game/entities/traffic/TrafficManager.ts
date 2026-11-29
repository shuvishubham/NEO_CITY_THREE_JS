import { Quaternion, Vector3 } from "three";
import type { Object3D } from "three";
import type { RapierCollider, RapierRigidBody, useRapier } from "@react-three/rapier";
import { Rng } from "../../core/rng";
import { CITY, PITCH } from "../../world/city/config";
import {
  DIRS,
  ROAD_HALF,
  STOP_BACK,
  dirAxis,
  lanePoint,
  type Dir,
} from "../../world/city/navigation";
import type { GameWorld } from "../../world/GameWorld";
import { CAR_COLORS, RIDE_HEIGHT, VEHICLE } from "../vehicle/config";
import { distanceToCarBody } from "../vehicle/interaction";
import type { VehicleHandle } from "../vehicle/registry";
import { VehicleController } from "../vehicle/VehicleController";
import type { VehicleVisualState } from "../vehicle/VehicleModel";

type RapierContext = ReturnType<typeof useRapier>;

export const TRAFFIC = {
  cruise: 11, // ≈40 km/h city driving
  turnSpeed: 5.5,
  accel: 4,
  decel: 7,
  emergencyDecel: 18,
  /** Bumper-to-bumper gap kept when queueing. */
  minGap: 2.5,
  lookAhead: 30,
  spawnMin: 45,
  spawnMax: 110,
  despawn: 130,
  /** Stuck this long behind something (out of sight) → recycle elsewhere. */
  stuckRecycle: 15,
} as const;

/** Lane length between two intersection boxes. */
const LANE_LEN = PITCH - 2 * ROAD_HALF;
const HALF_LEN = VEHICLE.half[2];
const HALF_WID = VEHICLE.half[0];
const AXIS_Y = new Vector3(0, 1, 0);
const q = new Quaternion();

interface Turn {
  p0: { x: number; z: number };
  p1: { x: number; z: number };
  p2: { x: number; z: number };
  length: number;
}

/** One AI car. Also the visual state its VehicleModel reads. */
export class TrafficAgent implements VehicleVisualState {
  active = false;
  readonly color: string;
  body: RapierRigidBody | null = null;
  collider: RapierCollider | null = null;
  /** Interpolated scene object (for cameras following a taken car). */
  object: Object3D | null = null;
  /** Asked to pull up (someone is taking the car). */
  yielding = false;
  /** Taken by the player: now a normal player vehicle, not AI-driven. */
  takenOver: VehicleHandle | null = null;
  /** Undoes the take-over (unregister + dispose the controller). */
  releaseTakeover: (() => void) | null = null;

  // Route: on the lane leaving intersection (k, m) heading `dir`, or in the
  // turn through the next intersection towards `next`.
  k = 0;
  m = 0;
  dir: Dir = 0;
  next: Dir = 0;
  inTurn = false;
  turn: Turn | null = null;
  s = 0;

  x = 0;
  z = 0;
  yaw = 0;
  speed = 0;
  steerAngle = 0;
  wheelSpin = 0;
  braking = false;
  reversing = false;
  slope = 0;
  stuck = 0;

  constructor(readonly id: number, rng: Rng) {
    this.color = rng.pick(CAR_COLORS);
  }
}

/**
 * Lane-following traffic. Pure logic: no rendering, no React. Cars move
 * kinematically along precomputed lanes and curves (no physics forces), so
 * they never spin out or pile up; their colliders still block the player.
 */
export class TrafficManager {
  readonly agents: TrafficAgent[];
  private readonly rng: Rng;
  private spawnTimer = 0;
  private populated = false;
  private enabled = true;

  constructor(
    private readonly world: GameWorld,
    poolSize: number,
    seed: number,
  ) {
    this.rng = new Rng(seed ^ 0x7aff1c);
    this.agents = Array.from({ length: poolSize }, (_, i) => new TrafficAgent(i, this.rng));
  }

  private physics: RapierContext | null = null;

  /** Rapier world + module, needed to turn a taken car into a player vehicle. */
  setPhysics(ctx: RapierContext) {
    this.physics = ctx;
  }

  attach(index: number, body: RapierRigidBody, collider: RapierCollider, object: Object3D) {
    const a = this.agents[index];
    a.body = body;
    a.collider = collider;
    a.object = object;
    this.park(a);
  }

  /** An AI car near `p` slow enough to be stopped and taken. */
  findTakeable(p: { x: number; z: number }): TrafficAgent | null {
    let best: TrafficAgent | null = null;
    let bestD: number = VEHICLE.takeReach;
    for (const a of this.agents) {
      if (!a.active || a.takenOver || a.speed > VEHICLE.takeMaxSpeed) continue;
      const d = distanceToCarBody(a.x, a.z, a.yaw, p);
      if (d < bestD) {
        best = a;
        bestD = d;
      }
    }
    return best;
  }

  /**
   * Hand an AI car to the player: the same body becomes a normal player
   * vehicle (own controller, registered as enterable), keeping its speed.
   */
  takeOver(a: TrafficAgent): VehicleHandle | null {
    const ctx = this.physics;
    if (!ctx || !a.body || !a.collider || !a.object || a.takenOver) return null;
    const controller = new VehicleController(ctx.world, ctx.rapier, a.body, a.collider, a.yaw);
    controller.velocity.set(Math.sin(a.yaw) * a.speed, 0, Math.cos(a.yaw) * a.speed);
    controller.wake();
    const handle: VehicleHandle = { id: `traffic-${a.id}`, controller, body: a.body, object: a.object };
    const unregister = this.world.vehicles.add(handle);
    a.takenOver = handle;
    a.yielding = false;
    a.releaseTakeover = () => {
      unregister();
      controller.dispose();
    };
    return handle;
  }

  /** Switch ambient traffic off (clears the streets) or back on. */
  setEnabled(on: boolean) {
    this.enabled = on;
    if (!on) for (const a of this.agents) if (a.active && this.world.player.driving !== a.takenOver) this.park(a);
  }

  step(dt: number) {
    if (!this.enabled) return;
    this.spawnTimer -= dt;
    if (this.spawnTimer <= 0) {
      this.spawnTimer = 0.5;
      this.manageSpawns();
    }
    for (const a of this.agents) {
      if (!a.active) continue;
      if (a.takenOver) this.mirrorTaken(a, dt);
      else this.drive(a, dt);
    }
  }

  /** A taken car simulates as a player vehicle; keep the agent's pose/visuals in sync. */
  private mirrorTaken(a: TrafficAgent, dt: number) {
    const c = a.takenOver!.controller;
    c.step(dt);
    const t = a.body!.translation();
    a.x = t.x;
    a.z = t.z;
    a.yaw = c.yaw;
    a.speed = c.speed;
    a.steerAngle = c.steerAngle;
    a.wheelSpin = c.wheelSpin;
    a.braking = c.braking;
    a.reversing = c.reversing;
    a.slope = c.slope;
  }

  get activeCount() {
    return this.agents.filter((a) => a.active).length;
  }

  // ── Driving ──────────────────────────────────────────────────────────────

  private drive(a: TrafficAgent, dt: number) {
    const prevYaw = a.yaw;
    let target: number = TRAFFIC.cruise;
    let blockedByObstacle = false;

    if (!a.inTurn) {
      const toEnd = LANE_LEN - a.s;
      // Slow for the coming turn.
      if (a.next !== a.dir) target = Math.min(target, Math.sqrt(TRAFFIC.turnSpeed ** 2 + 2 * TRAFFIC.decel * toEnd));
      // Signal at the stop line (committed once past it).
      const toStop = toEnd - STOP_BACK;
      if (toStop > -0.5) {
        const light = this.world.signals.state(dirAxis(a.dir));
        const mustStop = light === "red" || (light === "amber" && toStop > 4);
        if (mustStop) target = Math.min(target, toStop < 0.3 ? 0 : Math.sqrt(2 * TRAFFIC.decel * toStop));
      }
    } else if (a.next !== a.dir) {
      target = Math.min(target, TRAFFIC.turnSpeed);
    }
    if (a.yielding) target = 0;

    // Keep a gap to whatever is ahead.
    const gap = this.gapAhead(a);
    if (gap < TRAFFIC.lookAhead) {
      const limit = gap <= TRAFFIC.minGap ? 0 : Math.sqrt(2 * TRAFFIC.decel * (gap - TRAFFIC.minGap));
      if (limit < target) {
        target = limit;
        blockedByObstacle = true;
      }
    }

    if (target > a.speed) a.speed = Math.min(target, a.speed + TRAFFIC.accel * dt);
    else {
      const decel = gap < TRAFFIC.minGap + 1 || a.yielding ? TRAFFIC.emergencyDecel : TRAFFIC.decel * 1.5;
      a.speed = Math.max(target, a.speed - decel * dt);
    }
    a.braking = target < a.speed - 0.2 || (a.speed < 0.1 && target === 0);
    a.stuck = a.speed < 0.1 && blockedByObstacle ? a.stuck + dt : 0;

    this.advance(a, a.speed * dt);

    // Visual steering from the yaw rate (bicycle model, inverted).
    let dyaw = a.yaw - prevYaw;
    dyaw = Math.atan2(Math.sin(dyaw), Math.cos(dyaw));
    const steer = a.speed > 0.5 ? -Math.atan(((dyaw / dt) * VEHICLE.wheelBase) / a.speed) : 0;
    a.steerAngle += (Math.max(-0.6, Math.min(0.6, steer)) - a.steerAngle) * Math.min(1, dt * 10);
    a.wheelSpin += (a.speed * dt) / VEHICLE.wheelRadius;

    this.applyBody(a);

    if (a.stuck > TRAFFIC.stuckRecycle && !this.world.isInView({ x: a.x, y: 1, z: a.z }, 4)) this.park(a);
  }

  /** Move along lane → turn → next lane, updating position and heading. */
  private advance(a: TrafficAgent, ds: number) {
    a.s += ds;
    for (let guard = 0; guard < 3; guard++) {
      if (!a.inTurn && a.s >= LANE_LEN) {
        a.s -= LANE_LEN;
        a.inTurn = true;
        a.turn = this.makeTurn(a);
      } else if (a.inTurn && a.turn && a.s >= a.turn.length) {
        a.s -= a.turn.length;
        a.inTurn = false;
        a.turn = null;
        a.k += DIRS[a.dir].x;
        a.m += DIRS[a.dir].z;
        a.dir = a.next;
        a.next = this.chooseNext(a.k + DIRS[a.dir].x, a.m + DIRS[a.dir].z, a.dir);
      } else break;
    }

    if (!a.inTurn) {
      const p = lanePoint(a.k, a.m, a.dir, ROAD_HALF + a.s);
      a.x = p.x;
      a.z = p.z;
      a.yaw = Math.atan2(DIRS[a.dir].x, DIRS[a.dir].z);
    } else {
      const t = a.turn!;
      const u = Math.min(1, a.s / t.length);
      const v = 1 - u;
      a.x = v * v * t.p0.x + 2 * v * u * t.p1.x + u * u * t.p2.x;
      a.z = v * v * t.p0.z + 2 * v * u * t.p1.z + u * u * t.p2.z;
      const tx = 2 * v * (t.p1.x - t.p0.x) + 2 * u * (t.p2.x - t.p1.x);
      const tz = 2 * v * (t.p1.z - t.p0.z) + 2 * u * (t.p2.z - t.p1.z);
      if (tx || tz) a.yaw = Math.atan2(tx, tz);
    }
  }

  /** Quadratic curve from this lane's end to the next lane's start. */
  private makeTurn(a: TrafficAgent): Turn {
    const bk = a.k + DIRS[a.dir].x;
    const bm = a.m + DIRS[a.dir].z;
    const p0 = lanePoint(a.k, a.m, a.dir, PITCH - ROAD_HALF);
    const p2 = lanePoint(bk, bm, a.next, ROAD_HALF);
    // Corner where the two lane lines meet (or the midpoint going straight).
    const p1 =
      a.next === a.dir
        ? { x: (p0.x + p2.x) / 2, z: (p0.z + p2.z) / 2 }
        : dirAxis(a.dir) === "x"
          ? { x: p2.x, z: p0.z }
          : { x: p0.x, z: p2.z };
    let length = 0;
    let px = p0.x;
    let pz = p0.z;
    for (let i = 1; i <= 12; i++) {
      const u = i / 12;
      const v = 1 - u;
      const x = v * v * p0.x + 2 * v * u * p1.x + u * u * p2.x;
      const z = v * v * p0.z + 2 * v * u * p1.z + u * u * p2.z;
      length += Math.hypot(x - px, z - pz);
      px = x;
      pz = z;
    }
    return { p0, p1, p2, length };
  }

  /** Pick the exit at intersection (k, m): straight 50%, left/right 25% each, never off the grid or a U-turn. */
  private chooseNext(k: number, m: number, dir: Dir): Dir {
    const options: Dir[] = [];
    const weights: number[] = [];
    for (const d of [0, 1, 2, 3] as Dir[]) {
      if (DIRS[d].x === -DIRS[dir].x && DIRS[d].z === -DIRS[dir].z) continue;
      const nk = k + DIRS[d].x;
      const nm = m + DIRS[d].z;
      if (nk < 0 || nk > CITY.grid || nm < 0 || nm > CITY.grid) continue;
      options.push(d);
      weights.push(d === dir ? 2 : 1);
    }
    if (!options.length) return dir;
    let r = this.rng.next() * weights.reduce((s, w) => s + w, 0);
    for (let i = 0; i < options.length; i++) {
      r -= weights[i];
      if (r <= 0) return options[i];
    }
    return options[options.length - 1];
  }

  /**
   * Free distance ahead (bumper to obstacle) within the car's path corridor:
   * other traffic, the player (on foot or driving), parked/abandoned cars
   * and pedestrians in the road.
   */
  private gapAhead(a: TrafficAgent) {
    const hx = Math.sin(a.yaw);
    const hz = Math.cos(a.yaw);
    let gap = Infinity;
    const consider = (x: number, z: number, halfLen: number, halfWid: number) => {
      const rx = x - a.x;
      const rz = z - a.z;
      const f = rx * hx + rz * hz;
      if (f <= 0 || f > TRAFFIC.lookAhead + 5) return;
      const lat = Math.abs(rx * hz - rz * hx);
      if (lat > 1.0 + halfWid) return;
      gap = Math.min(gap, f - HALF_LEN - halfLen);
    };

    // (Taken cars are registered vehicles and are covered by the loop below.)
    for (const o of this.agents) if (o.active && o !== a && !o.takenOver) consider(o.x, o.z, HALF_LEN, HALF_WID);
    for (const v of this.world.vehicles.all()) {
      const t = v.body.translation();
      consider(t.x, t.z, HALF_LEN, HALF_WID);
    }
    const p = this.world.player;
    if (!p.driving) consider(p.position.x, p.position.z, 0.4, 0.4);
    const npcs = this.world.npcs;
    if (npcs) for (const n of npcs.npcs) if (n.active) consider(n.x, n.z, 0.35, 0.35);
    return gap;
  }

  // ── Spawning ─────────────────────────────────────────────────────────────

  private manageSpawns() {
    for (const a of this.agents) {
      if (!a.active) continue;
      if (a.takenOver && this.world.player.driving === a.takenOver) continue;
      const d = this.world.distanceToPlayer(a.x, a.z);
      // Abandoned taken cars rejoin the pool too, once far away and unseen.
      if (d > TRAFFIC.despawn && !this.world.isInView({ x: a.x, y: 1, z: a.z }, 4)) this.park(a);
    }
    // Fill up to the pool size; at startup populate the whole city at once.
    let budget = this.populated ? 1 : this.agents.length;
    for (const a of this.agents) {
      if (budget <= 0) break;
      if (a.active) continue;
      if (this.trySpawn(a, !this.populated)) budget--;
    }
    this.populated = true;
  }

  private trySpawn(a: TrafficAgent, initial: boolean) {
    for (let attempt = 0; attempt < 8; attempt++) {
      const k = this.rng.int(0, CITY.grid);
      const m = this.rng.int(0, CITY.grid);
      const dir = this.rng.int(0, 3) as Dir;
      const nk = k + DIRS[dir].x;
      const nm = m + DIRS[dir].z;
      if (nk < 0 || nk > CITY.grid || nm < 0 || nm > CITY.grid) continue;
      const s = this.rng.range(2, LANE_LEN - 14);
      const p = lanePoint(k, m, dir, ROAD_HALF + s);

      const d = this.world.distanceToPlayer(p.x, p.z);
      if (d < (initial ? 25 : TRAFFIC.spawnMin) || d > TRAFFIC.spawnMax + (initial ? 60 : 0)) continue;
      if (!initial && this.world.isInView({ x: p.x, y: 1, z: p.z }, 4)) continue;
      if (this.agents.some((o) => o.active && Math.hypot(o.x - p.x, o.z - p.z) < 14)) continue;
      let blocked = false;
      for (const v of this.world.vehicles.all()) {
        const t = v.body.translation();
        if (Math.hypot(t.x - p.x, t.z - p.z) < 8) blocked = true;
      }
      if (blocked) continue;

      a.k = k;
      a.m = m;
      a.dir = dir;
      a.next = this.chooseNext(nk, nm, dir);
      a.inTurn = false;
      a.turn = null;
      a.s = s;
      a.speed = initial ? 0 : TRAFFIC.cruise * 0.6;
      a.steerAngle = 0;
      a.stuck = 0;
      a.active = true;
      this.advance(a, 0);
      a.collider?.setEnabled(true);
      this.applyBody(a, true);
      return true;
    }
    return false;
  }

  private park(a: TrafficAgent) {
    if (a.takenOver) {
      a.releaseTakeover?.();
      a.releaseTakeover = null;
      a.takenOver = null;
    }
    a.yielding = false;
    a.reversing = false;
    a.slope = 0;
    a.active = false;
    a.speed = 0;
    a.collider?.setEnabled(false);
    if (a.body) {
      const p = { x: 0, y: -200 - a.id * 5, z: 0 };
      a.body.setTranslation(p, false);
      a.body.setNextKinematicTranslation(p);
    }
  }

  private applyBody(a: TrafficAgent, teleport = false) {
    if (!a.body) return;
    const p = { x: a.x, y: RIDE_HEIGHT, z: a.z };
    q.setFromAxisAngle(AXIS_Y, a.yaw);
    if (teleport) {
      a.body.setTranslation(p, true);
      a.body.setRotation(q, true);
    }
    a.body.setNextKinematicTranslation(p);
    a.body.setNextKinematicRotation(q);
  }
}
