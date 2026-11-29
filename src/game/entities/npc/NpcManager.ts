import type { RapierCollider, RapierRigidBody, useRapier } from "@react-three/rapier";
import { damp, dampAngle } from "../../core/math";
import { Rng } from "../../core/rng";
import { GROUP, NPC_GROUPS } from "../../physics/groups";
import { groundHeightAt, type SidewalkGraph } from "../../world/city/navigation";
import type { GameWorld } from "../../world/GameWorld";
import { PlayerAnimator } from "../player/PlayerAnimator";
import { createIdentity, type NpcIdentity } from "./npcData";

type RapierContext = ReturnType<typeof useRapier>;

export const NPC = {
  radius: 0.28,
  halfHeight: 0.55,
  /** Walk a bit faster on zebra crossings. */
  crossBoost: 1.35,
  /** Keep-right offset from the walking line, so oncoming people pass. */
  keepRight: 0.22,
  separation: 0.85,
  /** Full-rate simulation and animation only near the player. */
  nearRadius: 60,
  animRadius: 55,
  spawnMin: 35,
  spawnMax: 80,
  despawn: 95,
  talkReach: 2.2,
  probeInterval: 0.25,
  probeLength: 1.1,
} as const;

const CENTER = NPC.halfHeight + NPC.radius;

export type NpcState = "walk" | "idle" | "wait" | "talk" | "dodge" | "join";

export class Npc {
  active = false;
  identity: NpcIdentity;
  body: RapierRigidBody | null = null;
  collider: RapierCollider | null = null;

  from = 0;
  to = 0;
  edge = 0;
  x = 0;
  y = 0;
  z = 0;
  yaw = 0;
  vx = 0;
  vz = 0;
  state: NpcState = "walk";
  timer = 0;
  dodgeX = 0;
  dodgeZ = 0;
  probeTimer = 0;
  /** Lost their car to the player: grumpy dialogue until they respawn. */
  upset = false;
  /** Seconds left walking briskly (after being pulled out of a car). */
  hurry = 0;
  /** Point on the walking line they're heading back to ("join" state). */
  joinX = 0;
  joinZ = 0;
  /** Within animation range this frame (renderer reads it). */
  near = false;
  readonly animator = new PlayerAnimator();

  constructor(
    readonly id: number,
    rng: Rng,
  ) {
    this.identity = createIdentity(rng);
  }

  get speed() {
    return Math.hypot(this.vx, this.vz);
  }
}

/**
 * Pedestrians: waypoint walking on the sidewalk graph with cheap local
 * steering. Pure logic; the crowd renderer draws them with instancing.
 */
export class NpcManager {
  readonly npcs: Npc[];
  private readonly rng: Rng;
  private spawnTimer = 0;
  private populated = false;
  private enabled = true;
  private frame = 0;
  private ray: InstanceType<RapierContext["rapier"]["Ray"]> | null = null;
  private physics: RapierContext | null = null;

  constructor(
    private readonly world: GameWorld,
    private readonly graph: SidewalkGraph,
    poolSize: number,
    seed: number,
  ) {
    this.rng = new Rng(seed ^ 0x9ed);
    this.npcs = Array.from({ length: poolSize }, (_, i) => new Npc(i, this.rng));
  }

  /** Kinematic capsule per pedestrian, so the player and cars bump into them. */
  createBodies(ctx: RapierContext) {
    this.physics = ctx;
    this.ray = new ctx.rapier.Ray({ x: 0, y: 0, z: 0 }, { x: 1, y: 0, z: 0 });
    for (const n of this.npcs) {
      const body = ctx.world.createRigidBody(
        ctx.rapier.RigidBodyDesc.kinematicPositionBased().setTranslation(0, -300 - n.id * 3, 0),
      );
      const collider = ctx.world.createCollider(
        ctx.rapier.ColliderDesc.capsule(NPC.halfHeight, NPC.radius).setCollisionGroups(NPC_GROUPS),
        body,
      );
      collider.setEnabled(false);
      n.body = body;
      n.collider = collider;
    }
    return () => {
      for (const n of this.npcs) {
        if (n.body && ctx.world.getRigidBody(n.body.handle)) ctx.world.removeRigidBody(n.body);
        n.body = n.collider = null;
      }
      this.physics = null;
    };
  }

  /** Switch the crowd off (clears the sidewalks) or back on. */
  setEnabled(on: boolean) {
    this.enabled = on;
    if (!on) for (const n of this.npcs) if (n.active) this.deactivate(n);
  }

  step(dt: number) {
    if (!this.enabled) return;
    this.frame++;
    this.spawnTimer -= dt;
    if (this.spawnTimer <= 0) {
      this.spawnTimer = 0.5;
      this.manageSpawns();
    }
    this.resolveOverlaps();
    for (const n of this.npcs) {
      if (!n.active) continue;
      // Distance-based update rate: far pedestrians tick every 4th step.
      const d = this.world.distanceToPlayer(n.x, n.z);
      n.near = d < NPC.animRadius;
      if (d > NPC.nearRadius) {
        if ((this.frame + n.id) % 4) continue;
        this.update(n, dt * 4);
      } else {
        this.update(n, dt);
      }
    }
  }

  /**
   * Hard minimum spacing: steering alone can let two people converge on the
   * same corner. Nudge overlapping pairs apart (someone mid-conversation
   * stays put and the other steps aside).
   */
  private resolveOverlaps() {
    const min = NPC.radius * 2 + 0.04;
    const list = this.npcs;
    for (let i = 0; i < list.length; i++) {
      const a = list[i];
      if (!a.active) continue;
      for (let j = i + 1; j < list.length; j++) {
        const b = list[j];
        if (!b.active) continue;
        let dx = b.x - a.x;
        let dz = b.z - a.z;
        const d = Math.hypot(dx, dz);
        if (d >= min) continue;
        if (d < 1e-4) {
          dx = 1;
          dz = 0;
        } else {
          dx /= d;
          dz /= d;
        }
        const push = min - d;
        const wa = a.state === "talk" ? 0 : b.state === "talk" ? 1 : 0.5;
        a.x -= dx * push * wa;
        a.z -= dz * push * wa;
        b.x += dx * push * (1 - wa);
        b.z += dz * push * (1 - wa);
      }
    }
  }

  /** Closest pedestrian the player can talk to. */
  nearestTalkable(x: number, z: number): Npc | null {
    let best: Npc | null = null;
    let bestD: number = NPC.talkReach;
    for (const n of this.npcs) {
      if (!n.active || n.state === "dodge" || n.state === "join" || this.graph.edges[n.edge].crossing) continue;
      const d = Math.hypot(n.x - x, n.z - z);
      if (d < bestD) {
        best = n;
        bestD = d;
      }
    }
    return best;
  }

  /**
   * A driver climbing out of a car the player took: appears at (x, z), heads
   * for the nearest sidewalk and walks off away from `away`. Reuses a free
   * pool slot, or the furthest pedestrian if the pool is full.
   */
  spawnDriver(x: number, z: number, away: { x: number; z: number }): Npc | null {
    let n = this.npcs.find((o) => !o.active) ?? null;
    if (!n) {
      let far = -1;
      for (const o of this.npcs) {
        const d = this.world.distanceToPlayer(o.x, o.z);
        if (o.state !== "talk" && d > far) {
          far = d;
          n = o;
        }
      }
      if (n) this.deactivate(n);
    }
    if (!n) return null;

    // Nearest point on a sidewalk edge (not a crossing).
    let best = { d: Infinity, x: 0, z: 0, edge: 0 };
    for (const e of this.graph.edges) {
      if (e.crossing) continue;
      const a = this.graph.nodes[e.a];
      const b = this.graph.nodes[e.b];
      const ex = b.x - a.x;
      const ez = b.z - a.z;
      const t = Math.max(0, Math.min(1, ((x - a.x) * ex + (z - a.z) * ez) / (ex * ex + ez * ez)));
      const px = a.x + ex * t;
      const pz = a.z + ez * t;
      const d = Math.hypot(px - x, pz - z);
      if (d < best.d) best = { d, x: px, z: pz, edge: e.id };
    }
    const e = this.graph.edges[best.edge];
    const a = this.graph.nodes[e.a];
    const b = this.graph.nodes[e.b];
    // Walk towards whichever end is further from the player.
    const awayFromA = Math.hypot(a.x - away.x, a.z - away.z) > Math.hypot(b.x - away.x, b.z - away.z);
    n.edge = e.id;
    n.to = awayFromA ? e.a : e.b;
    n.from = awayFromA ? e.b : e.a;
    n.joinX = best.x;
    n.joinZ = best.z;
    n.x = x;
    n.z = z;
    n.y = groundHeightAt(x, z);
    n.vx = n.vz = 0;
    n.yaw = Math.atan2(best.x - x, best.z - z);
    n.state = "join";
    n.upset = true;
    n.hurry = 5;
    n.active = true;
    if (n.body) {
      const p = { x, y: n.y + CENTER, z };
      n.body.setTranslation(p, true);
      n.body.setNextKinematicTranslation(p);
    }
    n.collider?.setEnabled(true);
    return n;
  }

  startTalk(id: number) {
    const n = this.npcs[id];
    n.state = "talk";
    n.vx = n.vz = 0;
  }

  endTalk(id: number) {
    const n = this.npcs[id];
    if (n.state === "talk") n.state = "walk";
  }

  // ── Behaviour ────────────────────────────────────────────────────────────

  private update(n: Npc, dt: number) {
    const nodes = this.graph.nodes;
    const edge = this.graph.edges[n.edge];
    const to = nodes[n.to];
    const from = nodes[n.from];
    const player = this.world.player;
    let wantX = 0;
    let wantZ = 0;

    // Fast car bearing down? Jump out of its path.
    if (n.state !== "dodge" && n.state !== "talk" && n.state !== "join") this.checkDodge(n);

    switch (n.state) {
      case "talk": {
        // Face the player while chatting.
        n.yaw = dampAngle(n.yaw, Math.atan2(player.position.x - n.x, player.position.z - n.z), 8, dt);
        break;
      }
      case "idle": {
        n.timer -= dt;
        if (n.timer <= 0) n.state = "walk";
        break;
      }
      case "wait": {
        // At the kerb: cross only with enough green left to make it over.
        const signals = this.world.signals;
        const needed = edge.length / (n.identity.walkSpeed * NPC.crossBoost) + 0.5;
        if (signals.state(edge.axis) === "green" && signals.greenLeft(edge.axis) > needed) n.state = "walk";
        break;
      }
      case "join": {
        // Off the graph (just got out of a car): head straight for the
        // sidewalk, then carry on along the planned edge.
        const rx = n.joinX - n.x;
        const rz = n.joinZ - n.z;
        const dist = Math.hypot(rx, rz);
        if (dist < 0.3) n.state = "walk";
        else {
          const speed = n.identity.walkSpeed * 1.8;
          wantX = (rx / dist) * speed;
          wantZ = (rz / dist) * speed;
        }
        break;
      }
      case "dodge": {
        n.timer -= dt;
        wantX = n.dodgeX;
        wantZ = n.dodgeZ;
        if (n.timer <= 0) n.state = "walk";
        break;
      }
      case "walk": {
        const dx = to.x - from.x;
        const dz = to.z - from.z;
        const len = Math.hypot(dx, dz) || 1;
        // Keep right of the walking line so oncoming people pass each other.
        const tx = to.x + (-dz / len) * NPC.keepRight;
        const tz = to.z + (dx / len) * NPC.keepRight;
        const rx = tx - n.x;
        const rz = tz - n.z;
        const dist = Math.hypot(rx, rz);
        if (dist < 0.35) {
          this.arrive(n);
          break;
        }
        if (n.hurry > 0) n.hurry -= dt;
        const speed = n.identity.walkSpeed * (edge.crossing ? NPC.crossBoost : 1) * (n.hurry > 0 ? 1.6 : 1);
        wantX = (rx / dist) * speed;
        wantZ = (rz / dist) * speed;

        // The player standing in the way: pause, then edge past.
        if (!player.driving) {
          const px = player.position.x - n.x;
          const pz = player.position.z - n.z;
          const pd = Math.hypot(px, pz);
          if (pd < 1.3 && px * wantX + pz * wantZ > 0) {
            wantX = -pz / pd * 0.6;
            wantZ = px / pd * 0.6;
          }
        }

        // Obstacles (a car left on the sidewalk, a hedge...): turn back.
        n.probeTimer -= dt;
        if (n.probeTimer <= 0) {
          n.probeTimer = NPC.probeInterval;
          if (this.blockedAhead(n, wantX / speed, wantZ / speed)) {
            [n.from, n.to] = [n.to, n.from];
            wantX = wantZ = 0;
          }
        }
        break;
      }
    }

    // Separation from nearby pedestrians (also while queueing at a crossing,
    // so people waiting at the same corner spread out).
    if (n.state !== "talk") {
      for (const o of this.npcs) {
        if (o === n || !o.active) continue;
        const ox = n.x - o.x;
        const oz = n.z - o.z;
        const d = Math.hypot(ox, oz);
        if (d > 0.01 && d < NPC.separation) {
          const push = (NPC.separation - d) / NPC.separation;
          wantX += (ox / d) * push * 1.5;
          wantZ += (oz / d) * push * 1.5;
        }
      }
    }

    n.vx = damp(n.vx, wantX, 8, dt);
    n.vz = damp(n.vz, wantZ, 8, dt);
    n.x += n.vx * dt;
    n.z += n.vz * dt;
    n.y = damp(n.y, groundHeightAt(n.x, n.z), 15, dt);
    if (n.state !== "talk" && n.speed > 0.2) n.yaw = dampAngle(n.yaw, Math.atan2(n.vx, n.vz), 10, dt);

    n.body?.setNextKinematicTranslation({ x: n.x, y: n.y + CENTER, z: n.z });
  }

  /** Reached the target corner: maybe idle, then pick the next edge. */
  private arrive(n: Npc) {
    const node = this.graph.nodes[n.to];
    const options = node.edges.filter((e) => e !== n.edge);
    const walks = options.filter((e) => !this.graph.edges[e].crossing);
    const crossings = options.filter((e) => this.graph.edges[e].crossing);
    const pool = crossings.length && (this.rng.chance(0.3) || !walks.length) ? crossings : walks.length ? walks : options;
    const next = pool.length ? this.rng.pick(pool) : n.edge;
    const e = this.graph.edges[next];
    n.edge = next;
    n.from = n.to;
    n.to = e.a === n.from ? e.b : e.a;
    if (e.crossing) n.state = "wait";
    else if (this.rng.chance(0.2)) {
      n.state = "idle";
      n.timer = this.rng.range(2, 5);
    }
  }

  private checkDodge(n: Npc) {
    const car = this.world.player.driving;
    if (!car) return;
    const speed = Math.abs(car.controller.speed);
    if (speed < 4) return;
    const t = car.body.translation();
    const hx = Math.sin(car.controller.yaw);
    const hz = Math.cos(car.controller.yaw);
    const rx = n.x - t.x;
    const rz = n.z - t.z;
    const f = rx * hx + rz * hz;
    const lat = rx * hz - rz * hx;
    if (f > 0 && f < 4 + speed * 0.6 && Math.abs(lat) < 1.9) {
      // Leap sideways, away from the car's line, unless a wall is that way.
      let side = lat >= 0 ? 1 : -1;
      if (this.blockedAhead(n, hz * side, -hx * side)) side = -side;
      n.state = "dodge";
      n.timer = 0.7;
      n.dodgeX = hz * side * 4.5;
      n.dodgeZ = -hx * side * 4.5;
    }
  }

  private blockedAhead(n: Npc, dx: number, dz: number) {
    const ctx = this.physics;
    if (!ctx || !this.ray || (!dx && !dz)) return false;
    const len = Math.hypot(dx, dz);
    this.ray.origin = { x: n.x, y: n.y + 1, z: n.z };
    this.ray.dir = { x: dx / len, y: 0, z: dz / len };
    const hit = ctx.world.castRay(this.ray, NPC.probeLength, true, undefined, undefined, n.collider ?? undefined);
    // People (the player, other pedestrians) are handled by steering, not by
    // turning around.
    return !!hit && !((hit.collider.collisionGroups() >>> 16) & (GROUP.player | GROUP.npc));
  }

  // ── Spawning ─────────────────────────────────────────────────────────────

  private manageSpawns() {
    for (const n of this.npcs) {
      if (!n.active || n.state === "talk") continue;
      const d = this.world.distanceToPlayer(n.x, n.z);
      if (d > NPC.despawn && !this.world.isInView({ x: n.x, y: n.y + 1, z: n.z }, 2)) this.deactivate(n);
    }
    let budget = this.populated ? 2 : this.npcs.length;
    for (const n of this.npcs) {
      if (budget <= 0) break;
      if (!n.active && this.trySpawn(n, !this.populated)) budget--;
    }
    this.populated = true;
  }

  private trySpawn(n: Npc, initial: boolean) {
    const edges = this.graph.edges;
    for (let attempt = 0; attempt < 8; attempt++) {
      const e = edges[this.rng.int(0, edges.length - 1)];
      if (e.crossing) continue;
      const a = this.graph.nodes[e.a];
      const b = this.graph.nodes[e.b];
      const t = this.rng.range(0.1, 0.9);
      const x = a.x + (b.x - a.x) * t;
      const z = a.z + (b.z - a.z) * t;
      const d = this.world.distanceToPlayer(x, z);
      if (d < (initial ? 6 : NPC.spawnMin) || d > NPC.spawnMax) continue;
      if (!initial && this.world.isInView({ x, y: 1, z }, 2)) continue;
      if (this.npcs.some((o) => o.active && Math.hypot(o.x - x, o.z - z) < 1.5)) continue;

      const forward = this.rng.chance(0.5);
      n.edge = e.id;
      n.from = forward ? e.a : e.b;
      n.to = forward ? e.b : e.a;
      n.x = x;
      n.z = z;
      n.y = groundHeightAt(x, z);
      n.vx = n.vz = 0;
      n.yaw = Math.atan2(this.graph.nodes[n.to].x - x, this.graph.nodes[n.to].z - z);
      n.state = this.rng.chance(0.15) ? "idle" : "walk";
      n.timer = this.rng.range(1, 4);
      n.active = true;
      if (n.body) {
        const p = { x, y: n.y + CENTER, z };
        n.body.setTranslation(p, true);
        n.body.setNextKinematicTranslation(p);
      }
      n.collider?.setEnabled(true);
      return true;
    }
    return false;
  }

  private deactivate(n: Npc) {
    n.upset = false;
    n.hurry = 0;
    n.active = false;
    n.near = false;
    n.collider?.setEnabled(false);
    if (n.body) {
      const p = { x: 0, y: -300 - n.id * 3, z: 0 };
      n.body.setTranslation(p, false);
      n.body.setNextKinematicTranslation(p);
    }
  }
}
