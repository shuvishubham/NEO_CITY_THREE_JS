import { Face, shade, type RGB } from "../../core/MeshBuilder";
import type { Rng } from "../../core/rng";
import { CITY, CITY_ORIGIN, CITY_SIZE, blockStart, roadCenter } from "./config";
import { addCollider, type CityContext } from "./context";
import { SIDES, type Block, type Rect, type Side } from "./layout";
import { PALETTE } from "./palette";
import { addBench, addBin, addGrass, addHydrant, addStreetlight, addTrafficLight, addTree } from "./props";
import { DRIVE_LANE } from "./navigation";
import { rgb } from "../../core/MeshBuilder";

const CURB = CITY.curb;
const MANHOLE = rgb("#232427");
const MANHOLE_RIM = rgb("#55575c");
const DRAIN = rgb("#1b1c1f");
// Overlays sit a couple of centimetres apart so they never z-fight at range.
const MARK_Y = 0.02;

/** Walks along one edge of a rectangle; `inset` measures inward from the edge. */
export function edgeFrame(r: Rect, side: Side) {
  const len = side === "n" || side === "s" ? r.x1 - r.x0 : r.z1 - r.z0;
  const at = (t: number, inset: number): [number, number] => {
    switch (side) {
      case "s":
        return [r.x0 + t, r.z1 - inset];
      case "n":
        return [r.x1 - t, r.z0 + inset];
      case "e":
        return [r.x1 - inset, r.z1 - t];
      case "w":
        return [r.x0 + inset, r.z0 + t];
    }
  };
  /** Rotation that turns local +z to face out of this edge. */
  const rotOut = { s: 0, n: Math.PI, e: Math.PI / 2, w: -Math.PI / 2 }[side];
  return { len, at, rotOut };
}

function mark(ctx: CityContext, x: number, z: number, w: number, l: number, color: RGB, y = MARK_Y) {
  ctx.inst.markings.add(x, y, z, { scale: [w, 0.02, l], color });
}

/** Asphalt base, lane markings, crossings, and the outer sidewalk ring. */
export function buildRoads(ctx: CityContext, rng: Rng) {
  const lo = CITY_ORIGIN;
  const hi = -CITY_ORIGIN;
  ctx.ground.box(lo, -0.4, lo, hi, 0, hi, PALETTE.asphalt, { skip: Face.NY });

  // Outer sidewalk ring, so the city edge has a finished kerb.
  const sw = CITY.sidewalk;
  const ring: [number, number, number, number][] = [
    [lo - sw, lo - sw, hi + sw, lo],
    [lo - sw, hi, hi + sw, hi + sw],
    [lo - sw, lo, lo, hi],
    [hi, lo, hi + sw, hi],
  ];
  for (const [x0, z0, x1, z1] of ring) {
    ctx.ground.box(x0, -0.4, z0, x1, CURB, z1, PALETTE.sidewalk, { skip: Face.NY });
    addCollider(ctx, x0, -0.4, z0, x1, CURB, z1);
  }

  const n = CITY.grid;
  const half = CITY.road / 2;
  const mid = Math.floor(n / 2);

  for (let k = 0; k <= n; k++) {
    const c = roadCenter(k);
    const avenue = k === mid || k === mid + 1;
    for (let j = 0; j < n; j++) {
      const s0 = blockStart(j);
      const s1 = s0 + CITY.block;
      // Same pattern on the road along z (x = c) and the road along x (z = c).
      for (const alongZ of [true, false]) {
        const put = (across: number, along: number, w: number, l: number, color: RGB, y = MARK_Y) =>
          alongZ ? mark(ctx, c + across, along, w, l, color, y) : mark(ctx, along, c + across, l, w, color, y);

        // Centre line: double yellow on the avenues, dashed white elsewhere.
        const a0 = s0 + 6.5;
        const a1 = s1 - 6.5;
        if (avenue) {
          for (const off of [-0.18, 0.18]) put(off, (a0 + a1) / 2, 0.14, a1 - a0, PALETTE.markingYellow);
        } else {
          for (let t = a0; t + 3 <= a1; t += 6) put(0, t + 1.5, 0.15, 3, PALETTE.markingWhite);
        }
        // Edge lines.
        for (const off of [-half + 0.5, half - 0.5]) put(off, (a0 + a1) / 2, 0.12, a1 - a0, PALETTE.markingWhite);

        // Lane arrows approaching each intersection (one per direction).
        for (const [end, dir, side] of [[s1, 1, -1], [s0, -1, 1]] as const) {
          // Right-hand lane: on roads along x, "across" is z, so the sign flips.
          const lane = (alongZ ? side : -side) * DRIVE_LANE;
          const at = end - dir * 9;
          put(lane, at - dir * 0.5, 0.18, 2.0, PALETTE.markingWhite);
          put(lane, at + dir * 0.6, 0.95, 0.25, PALETTE.markingWhite);
          put(lane, at + dir * 0.85, 0.6, 0.25, PALETTE.markingWhite);
          put(lane, at + dir * 1.1, 0.25, 0.25, PALETTE.markingWhite);
        }
        // A manhole per segment, and storm drains in the gutters by the crossings.
        const mh = rng.range(s0 + 10, s1 - 10);
        const mhAcross = rng.pick([-DRIVE_LANE, DRIVE_LANE, 0.0]);
        put(mhAcross, mh, 1.0, 1.0, MANHOLE_RIM, 0.0);
        put(mhAcross, mh, 0.78, 0.78, MANHOLE, 0.004);
        for (const [edge, dir] of [[s0, 1], [s1, -1]] as const) {
          for (const g of [-half + 0.3, half - 0.3]) put(g, edge + dir * 6.2, 0.4, 0.9, DRAIN, 0.002);
        }

        // Zebra crossings and stop lines at both ends.
        for (const [edge, dir] of [[s0, 1], [s1, -1]] as const) {
          for (let x = -half + 1; x <= half - 1; x += 1.1) {
            put(x, edge + dir * 2.2, 0.55, 3, PALETTE.markingWhite);
          }
          const stopSide = dir === 1 ? 1 : -1;
          put((stopSide * half) / 2, edge + dir * 4.4, half - 0.6, 0.35, PALETTE.markingWhite);
        }
      }
    }
  }

  // Hairline cracks and tar seams at odd angles.
  for (let i = 0; i < 160; i++) {
    const k = rng.int(0, n);
    const along = rng.range(lo + 4, hi - 4);
    const across = roadCenter(k) + rng.range(-half + 1, half - 1);
    const [x, z] = rng.chance(0.5) ? [across, along] : [along, across];
    ctx.inst.markings.add(x, 0.001, z, { rotY: rng.range(0, Math.PI), scale: [0.06, 0.02, rng.range(1, 4)], color: PALETTE.asphaltPatch });
  }

  // Asphalt repairs and worn patches break up the flat road colour.
  for (let i = 0; i < 90; i++) {
    const k = rng.int(0, n);
    const along = rng.range(lo + 4, hi - 4);
    const across = roadCenter(k) + rng.range(-half + 1.5, half - 1.5);
    const w = rng.range(1.2, 4);
    const l = rng.range(1.5, 6);
    const color = rng.chance(0.6) ? PALETTE.asphaltPatch : PALETTE.asphaltWorn;
    if (rng.chance(0.5)) mark(ctx, across, along, w, l, color, 0);
    else mark(ctx, along, across, l, w, color, 0);
  }
}

/** Raised block: kerb, sidewalk paving joints and the inner surface. */
export function buildBlockGround(ctx: CityContext, block: Block) {
  const g = ctx.ground;
  g.box(block.x0, -0.4, block.z0, block.x1, CURB, block.z1, PALETTE.curb, { skip: Face.NY });
  addCollider(ctx, block.x0, -0.4, block.z0, block.x1, CURB, block.z1);

  const sw = CITY.sidewalk;
  const y = CURB + 0.02;
  const top = (x0: number, z0: number, x1: number, z1: number, color: RGB, yy = y) =>
    g.quad([x0, yy, z1], [x1, yy, z1], [x1, yy, z0], [x0, yy, z0], [0, 1, 0], color);

  // Sidewalk ring (inside a 0.3 m kerb stone).
  const k = 0.3;
  const { x0, z0, x1, z1 } = block;
  top(x0 + k, z0 + k, x1 - k, z0 + sw, PALETTE.sidewalk);
  top(x0 + k, z1 - sw, x1 - k, z1 - k, PALETTE.sidewalk);
  top(x0 + k, z0 + sw, x0 + sw, z1 - sw, PALETTE.sidewalk);
  top(x1 - sw, z0 + sw, x1 - k, z1 - sw, PALETTE.sidewalk);

  // Paving joints every 2 m.
  const joint = shade(PALETTE.sidewalk, 0.82);
  const jy = y + 0.015;
  for (let t = x0 + 2; t < x1 - 1; t += 2) {
    top(t - 0.04, z0 + k, t + 0.04, z0 + sw, joint, jy);
    top(t - 0.04, z1 - sw, t + 0.04, z1 - k, joint, jy);
  }
  for (let t = z0 + 2; t < z1 - 1; t += 2) {
    top(x0 + k, t - 0.04, x0 + sw, t + 0.04, joint, jy);
    top(x1 - sw, t - 0.04, x1 - k, t + 0.04, joint, jy);
  }

  // Tactile paving where each zebra crossing meets the kerb.
  const tactile = rgb("#b9a05a");
  for (const z of [z0 + 2.2, z1 - 2.2]) {
    top(x0 + k, z - 1.5, x0 + 1.1, z + 1.5, tactile, jy);
    top(x1 - 1.1, z - 1.5, x1 - k, z + 1.5, tactile, jy);
  }
  for (const x of [x0 + 2.2, x1 - 2.2]) {
    top(x - 1.5, z0 + k, x + 1.5, z0 + 1.1, tactile, jy);
    top(x - 1.5, z1 - 1.1, x + 1.5, z1 - k, tactile, jy);
  }

  const inner = block.inner;
  const surface =
    block.district === "residential"
      ? PALETTE.lawn
      : block.district === "park"
        ? PALETTE.grass
        : PALETTE.plaza;
  top(inner.x0, inner.z0, inner.x1, inner.z1, surface);

  if (surface === PALETTE.plaza) {
    for (let t = inner.x0 + 4; t < inner.x1; t += 4) top(t - 0.06, inner.z0, t + 0.06, inner.z1, PALETTE.plazaAccent, y + 0.015);
    for (let t = inner.z0 + 4; t < inner.z1; t += 4) top(inner.x0, t - 0.06, inner.x1, t + 0.06, PALETTE.plazaAccent, y + 0.015);
  }
}

/** Street furniture along every sidewalk edge of a block. */
export function buildSidewalkProps(ctx: CityContext, block: Block, rng: Rng) {
  for (const side of SIDES) {
    const e = edgeFrame(block, side);
    for (let t = 6; t < e.len - 4; t += 16) {
      const [lx, lz] = e.at(t, 0.6);
      addStreetlight(ctx, lx, CURB, lz, e.rotOut);

      // Trees sit between lamps; the last gap may run past the corner.
      if (t + 8 < e.len - 3) {
        const [tx, tz] = e.at(t + 8, 1.1);
        ctx.ground.box(tx - 0.65, CURB, tz - 0.65, tx + 0.65, CURB + 0.05, tz + 0.65, PALETTE.soil, { skip: Face.NY });
        addTree(ctx, tx, CURB, tz, rng, rng.range(0.8, 1));
      }

      if (rng.chance(0.35)) {
        const [bx, bz] = e.at(t + 4.5, 2.6);
        addBench(ctx, bx, CURB, bz, e.rotOut);
      }
    }
    if (rng.chance(0.55)) {
      const [bx, bz] = e.at(11.5, 0.6);
      addBin(ctx, bx, CURB, bz);
    }
    if (rng.chance(0.4)) {
      const [hx, hz] = e.at(3.2, 0.6);
      addHydrant(ctx, hx, CURB, hz, e.rotOut);
    }
    // Signal at the far corner of each edge, arm reaching over the road.
    const [cx, cz] = e.at(e.len - 1, 0.8);
    addTrafficLight(ctx, cx, CURB, cz, e.rotOut);
  }
}

/** Street lights on the outer ring sidewalk, and the green belt beyond. */
export function buildOutskirts(ctx: CityContext, rng: Rng) {
  ctx.ground.box(-1500, -0.6, -1500, 1500, -0.03, 1500, PALETTE.grass, { skip: Face.NY });

  const outer: Rect = {
    x0: CITY_ORIGIN - CITY.sidewalk,
    z0: CITY_ORIGIN - CITY.sidewalk,
    x1: -CITY_ORIGIN + CITY.sidewalk,
    z1: -CITY_ORIGIN + CITY.sidewalk,
  };
  for (const side of SIDES) {
    const e = edgeFrame(outer, side);
    for (let t = 10; t < e.len - 6; t += 18) {
      const [x, z] = e.at(t, 2.9);
      addStreetlight(ctx, x, CURB, z, e.rotOut + Math.PI);
    }
  }

  // Tree belt: denser near the city, thinning out into the fog.
  const inner = CITY_SIZE / 2 + CITY.sidewalk + 4;
  const outerR = inner + CITY.outskirts;
  for (let i = 0; i < 420; i++) {
    const x = rng.range(-outerR, outerR);
    const z = rng.range(-outerR, outerR);
    const d = Math.max(Math.abs(x), Math.abs(z));
    if (d < inner) continue;
    if (rng.chance(((d - inner) / CITY.outskirts) * 0.6)) continue;
    addTree(ctx, x, -0.03, z, rng, rng.range(0.9, 1.5));
  }

  // Grass tufts in the green belt, densest near the city edge.
  for (let i = 0; i < 1600; i++) {
    const x = rng.range(-inner - 40, inner + 40);
    const z = rng.range(-inner - 40, inner + 40);
    const d = Math.max(Math.abs(x), Math.abs(z));
    if (d < inner - 2 || rng.chance((d - inner) / 45)) continue;
    addGrass(ctx, x, -0.03, z, rng);
  }
}
