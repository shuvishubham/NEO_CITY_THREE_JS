import type { Rng } from "../core/rng";
import { CITY, roadCenter } from "../world/city/config";
import type { CityLayout } from "../world/city/layout";
import { DIRS, type Dir, type SidewalkGraph } from "../world/city/navigation";
import type { MissionId, MissionType, Objective } from "./types";

export interface MissionContext {
  graph: SidewalkGraph;
  layout: CityLayout;
  rng: Rng;
}

export interface MissionDef {
  id: MissionId;
  type: MissionType;
  title: string;
  description: string;
  briefing: string[];
  /** Shown in the briefing; also enforced (race: must be driving). */
  requirement: string | null;
  needsVehicle: boolean;
  /** Start marker (feet position on the ground). */
  start: { x: number; y: number; z: number; heading: number };
  startRadius: number;
  color: string;
  timeLimit: number;
  baseReward: number;
  /** Extra payout per whole second left on the clock. */
  timeBonus: number;
  build(ctx: MissionContext): Objective[];
}

const SIDEWALK_Y = CITY.curb;

/** A random point on the sidewalk walking line, `min`–`max` metres from `from`. */
function sidewalkPoint(ctx: MissionContext, from: { x: number; z: number }, min: number, max: number, avoid: { x: number; z: number }[] = [], spacing = 0) {
  const { graph, rng } = ctx;
  for (let attempt = 0; attempt < 400; attempt++) {
    const e = graph.edges[rng.int(0, graph.edges.length - 1)];
    if (e.crossing) continue;
    const a = graph.nodes[e.a];
    const b = graph.nodes[e.b];
    const t = rng.range(0.2, 0.8);
    const p = { x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t };
    const d = Math.hypot(p.x - from.x, p.z - from.z);
    if (d < min || d > max) continue;
    if (avoid.some((q) => Math.hypot(q.x - p.x, q.z - p.z) < spacing)) continue;
    return p;
  }
  throw new Error("No sidewalk point found");
}

/** Intersections visited by a random, non-reversing route across the grid. */
function raceRoute(rng: Rng, k: number, m: number, dir: Dir, legs: number) {
  const out: { k: number; m: number; dir: Dir }[] = [];
  for (let i = 0; i < legs; i++) {
    k += DIRS[dir].x;
    m += DIRS[dir].z;
    out.push({ k, m, dir });
    const options = ([0, 1, 2, 3] as Dir[]).filter((d) => {
      if (DIRS[d].x === -DIRS[dir].x && DIRS[d].z === -DIRS[dir].z) return false;
      const nk = k + DIRS[d].x;
      const nm = m + DIRS[d].z;
      return nk >= 0 && nk <= CITY.grid && nm >= 0 && nm <= CITY.grid;
    });
    // Prefer turns: a race through the grid should zig-zag.
    const turns = options.filter((d) => d !== dir);
    dir = turns.length && rng.chance(0.7) ? rng.pick(turns) : rng.pick(options);
  }
  return out;
}

export function missionDefinitions(layout: CityLayout): MissionDef[] {
  const mid = Math.floor(CITY.grid / 2);
  const avenue = roadCenter(mid + 1);
  const park = layout.blocks.find((b) => b.district === "park")!;
  const parkCx = (park.inner.x0 + park.inner.x1) / 2;
  const parkCz = (park.inner.z0 + park.inner.z1) / 2;

  return [
    {
      id: "courier",
      type: "delivery",
      title: "Courier Run",
      description: "A client across town needs a package. It's fragile, they're impatient. Grab it and get it there.",
      briefing: ["Collect the package", "Deliver it to the drop-off zone"],
      requirement: null,
      needsVehicle: false,
      // Sidewalk just east of the spawn avenue (clear of the parked starter car).
      start: { x: avenue + CITY.road / 2 + 1.8, y: SIDEWALK_Y, z: roadCenter(mid + 1) + CITY.road / 2 + 24, heading: 0 },
      startRadius: 2.5,
      color: "#ffb03b",
      timeLimit: 90,
      baseReward: 300,
      timeBonus: 3,
      build(ctx) {
        const s = this.start;
        const pickup = sidewalkPoint(ctx, s, 55, 110);
        const drop = sidewalkPoint(ctx, pickup, 120, 200);
        return [
          { kind: "reach", marker: "package", label: "Collect the package", x: pickup.x, y: SIDEWALK_Y, z: pickup.z, radius: 2.4 },
          { kind: "reach", marker: "dropoff", label: "Deliver the package", x: drop.x, y: SIDEWALK_Y, z: drop.z, radius: 3.5 },
        ];
      },
    },
    {
      id: "circuit",
      type: "race",
      title: "Neon Circuit",
      description: "An unofficial street race through downtown. Hit every gate before the clock runs out.",
      briefing: ["Drive through all 8 checkpoints in order", "Stay in a vehicle"],
      requirement: "Vehicle required",
      needsVehicle: true,
      // On the avenue just south of the spawn, facing north.
      start: { x: avenue, y: 0, z: roadCenter(mid + 1) + 12, heading: Math.PI },
      startRadius: 6,
      color: "#22e3f0",
      timeLimit: 50,
      baseReward: 400,
      timeBonus: 8,
      build(ctx) {
        const route = raceRoute(ctx.rng, mid + 1, mid + 2, 3 as Dir, 8);
        return route.map((r, i) => ({
          kind: "reach" as const,
          marker: "checkpoint" as const,
          label: `Checkpoint ${i + 1} of ${route.length}`,
          x: roadCenter(r.k),
          y: 0,
          z: roadCenter(r.m),
          radius: 8,
          heading: Math.atan2(DIRS[r.dir].x, DIRS[r.dir].z),
        }));
      },
    },
    {
      id: "shards",
      type: "collection",
      title: "Data Shards",
      description: "Six glowing data shards have scattered across the city. Find them all before the signal fades.",
      briefing: ["Find and collect 6 data shards", "Follow the beams of light"],
      requirement: null,
      needsVehicle: false,
      // Park path, south of the fountain.
      start: { x: parkCx, y: SIDEWALK_Y, z: parkCz + 9, heading: 0 },
      startRadius: 2.5,
      color: "#ff4fb4",
      timeLimit: 150,
      baseReward: 450,
      timeBonus: 2,
      build(ctx) {
        const items: { x: number; y: number; z: number; taken: boolean }[] = [];
        for (let i = 0; i < 6; i++) {
          const p = sidewalkPoint(ctx, this.start, 30, 140, items, 35);
          items.push({ x: p.x, y: SIDEWALK_Y + 1.2, z: p.z, taken: false });
        }
        return [{ kind: "collect", label: "Collect the data shards", items, radius: 2.2 }];
      },
    },
  ];
}
