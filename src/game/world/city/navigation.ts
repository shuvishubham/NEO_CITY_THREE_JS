import { CITY, CITY_ORIGIN, PITCH, roadCenter } from "./config";
import type { CityLayout } from "./layout";

// Navigation data derived from the layout. Pure data, shared by pedestrians
// (sidewalk graph) and traffic (lane network).

export type Axis = "x" | "z";

// ── Pedestrians ────────────────────────────────────────────────────────────

/** Walking line inside each block's sidewalk: clear of tree pits and benches. */
export const SIDEWALK_INSET = 1.8;

export interface NavNode {
  id: number;
  x: number;
  z: number;
  /** Indices into `edges`. */
  edges: number[];
}

export interface NavEdge {
  id: number;
  a: number;
  b: number;
  /** A zebra crossing over a road: only walk on the matching signal phase. */
  crossing: boolean;
  /** Axis walked along (crossings obey the signal for this axis). */
  axis: Axis;
  length: number;
}

export interface SidewalkGraph {
  nodes: NavNode[];
  edges: NavEdge[];
}

/**
 * One node per block corner (on the walking line), sidewalk edges around
 * each block, and crossing edges over every zebra crossing between blocks.
 */
export function buildSidewalkGraph(layout: CityLayout): SidewalkGraph {
  const nodes: NavNode[] = [];
  const edges: NavEdge[] = [];
  const n = CITY.grid;
  const corner = new Map<string, number>();
  const key = (i: number, j: number, sx: number, sz: number) => `${i},${j},${sx},${sz}`;

  for (const b of layout.blocks) {
    for (const sx of [0, 1]) {
      for (const sz of [0, 1]) {
        const id = nodes.length;
        nodes.push({
          id,
          x: sx ? b.x1 - SIDEWALK_INSET : b.x0 + SIDEWALK_INSET,
          z: sz ? b.z1 - SIDEWALK_INSET : b.z0 + SIDEWALK_INSET,
          edges: [],
        });
        corner.set(key(b.i, b.j, sx, sz), id);
      }
    }
  }

  const link = (a: number, b: number, crossing: boolean, axis: Axis) => {
    const id = edges.length;
    const na = nodes[a];
    const nb = nodes[b];
    edges.push({ id, a, b, crossing, axis, length: Math.hypot(nb.x - na.x, nb.z - na.z) });
    na.edges.push(id);
    nb.edges.push(id);
  };

  for (let i = 0; i < n; i++) {
    for (let j = 0; j < n; j++) {
      const c = (sx: number, sz: number) => corner.get(key(i, j, sx, sz))!;
      // Around the block.
      link(c(0, 0), c(1, 0), false, "x");
      link(c(0, 1), c(1, 1), false, "x");
      link(c(0, 0), c(0, 1), false, "z");
      link(c(1, 0), c(1, 1), false, "z");
      // Crossings to the east and south neighbours (at both corners).
      if (i + 1 < n) {
        for (const sz of [0, 1]) link(c(1, sz), corner.get(key(i + 1, j, 0, sz))!, true, "x");
      }
      if (j + 1 < n) {
        for (const sx of [0, 1]) link(c(sx, 1), corner.get(key(i, j + 1, sx, 0))!, true, "z");
      }
    }
  }
  return { nodes, edges };
}

// ── Traffic ────────────────────────────────────────────────────────────────

/** Driving lane centre, measured from the road centre line (drive on the right). */
export const DRIVE_LANE = 1.4;
/** Half the road width: lanes start/end at the intersection box edge. */
export const ROAD_HALF = CITY.road / 2;
/** Distance from the lane end (box edge) back to where a waiting car's centre stops. */
export const STOP_BACK = 4.4 + 2.1 + 0.4;

/** Unit travel directions. */
export const DIRS = [
  { x: 1, z: 0 },
  { x: -1, z: 0 },
  { x: 0, z: 1 },
  { x: 0, z: -1 },
] as const;
export type Dir = 0 | 1 | 2 | 3;

export const dirAxis = (d: Dir): Axis => (d < 2 ? "x" : "z");
/** Right-hand side of a heading (heading +z → right is -x). */
export const rightOf = (d: Dir) => ({ x: -DIRS[d].z, z: DIRS[d].x });

/** Intersection centre for grid indices (0..grid). */
export const intersection = (k: number, m: number) => ({ x: roadCenter(k), z: roadCenter(m) });

/** Point on the driving lane of a heading, `along` metres past intersection (k, m). */
export function lanePoint(k: number, m: number, d: Dir, along: number) {
  const c = intersection(k, m);
  const r = rightOf(d);
  // Right-hand traffic: the lane is offset towards the heading's right.
  return {
    x: c.x + DIRS[d].x * along + r.x * DRIVE_LANE,
    z: c.z + DIRS[d].z * along + r.z * DRIVE_LANE,
  };
}

/** Ground height under a point: raised block (sidewalk) or road. */
export function groundHeightAt(x: number, z: number) {
  const inBlock = (v: number) => {
    const local = v - CITY_ORIGIN - CITY.road;
    const i = Math.floor(local / PITCH);
    return i >= 0 && i < CITY.grid && local - i * PITCH <= CITY.block;
  };
  return inBlock(x) && inBlock(z) ? CITY.curb : 0;
}
