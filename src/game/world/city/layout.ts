import { Rng } from "../../core/rng";
import { CITY, blockStart } from "./config";

/** Compass side of a rectangle: n = -z, s = +z, e = +x, w = -x. */
export type Side = "n" | "s" | "e" | "w";
export const SIDES: readonly Side[] = ["n", "s", "e", "w"];

export type District = "landmark" | "downtown" | "commercial" | "residential" | "park";

export interface Rect {
  x0: number;
  z0: number;
  x1: number;
  z1: number;
}

export interface Lot extends Rect {
  /** Sides of this lot that face a street (candidates for entrances). */
  fronts: Side[];
}

export interface Block extends Rect {
  i: number;
  j: number;
  district: District;
  /** Area inside the sidewalk ring. */
  inner: Rect;
  lots: Lot[];
}

export interface CityLayout {
  blocks: Block[];
}

const ALLEY = 1.5;

/**
 * Pure layout pass: decides districts and parcels. No geometry here, so the
 * same layout can later drive streaming, minimaps or AI navigation.
 */
export function generateLayout(seed: number): CityLayout {
  const rng = new Rng(seed);
  const n = CITY.grid;
  const c = (n - 1) / 2;

  // One park in the inner ring, chosen by seed.
  const ring = [];
  for (let i = 0; i < n; i++)
    for (let j = 0; j < n; j++)
      if (Math.max(Math.abs(i - c), Math.abs(j - c)) === 1) ring.push([i, j]);
  const [pi, pj] = rng.pick(ring);

  const blocks: Block[] = [];
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < n; j++) {
      const x0 = blockStart(i);
      const z0 = blockStart(j);
      const rect = { x0, z0, x1: x0 + CITY.block, z1: z0 + CITY.block };
      const inner = shrink(rect, CITY.sidewalk);
      const ringDist = Math.max(Math.abs(i - c), Math.abs(j - c));

      let district: District;
      if (i === pi && j === pj) district = "park";
      else if (ringDist === 0) district = "landmark";
      else if (ringDist === 1) district = "downtown";
      else district = rng.chance(0.45) ? "commercial" : "residential";

      blocks.push({ ...rect, i, j, district, inner, lots: subdivide(inner, district, rng) });
    }
  }
  return { blocks };
}

function subdivide(inner: Rect, district: District, rng: Rng): Lot[] {
  if (district === "park" || district === "landmark") {
    return [{ ...inner, fronts: [...SIDES] }];
  }
  const split =
    district === "downtown"
      ? rng.pick([[1, 1], [2, 1], [1, 2]] as const)
      : district === "commercial"
        ? rng.pick([[2, 1], [1, 2], [2, 2]] as const)
        : rng.pick([[2, 2], [2, 2], [2, 1], [1, 2]] as const);

  const [nx, nz] = split;
  const lots: Lot[] = [];
  // Uneven split points make the street wall less regular.
  const cutX = nx === 2 ? inner.x0 + (inner.x1 - inner.x0) * rng.range(0.38, 0.62) : 0;
  const cutZ = nz === 2 ? inner.z0 + (inner.z1 - inner.z0) * rng.range(0.38, 0.62) : 0;
  for (let a = 0; a < nx; a++) {
    for (let b = 0; b < nz; b++) {
      const x0 = a === 0 ? inner.x0 : cutX + ALLEY / 2;
      const x1 = nx === 1 || a === 1 ? inner.x1 : cutX - ALLEY / 2;
      const z0 = b === 0 ? inner.z0 : cutZ + ALLEY / 2;
      const z1 = nz === 1 || b === 1 ? inner.z1 : cutZ - ALLEY / 2;
      const fronts: Side[] = [];
      if (b === 0) fronts.push("n");
      if (b === nz - 1) fronts.push("s");
      if (a === 0) fronts.push("w");
      if (a === nx - 1) fronts.push("e");
      lots.push({ x0, z0, x1, z1, fronts });
    }
  }
  return lots;
}

export function shrink(r: Rect, by: number): Rect {
  return { x0: r.x0 + by, z0: r.z0 + by, x1: r.x1 - by, z1: r.z1 - by };
}
