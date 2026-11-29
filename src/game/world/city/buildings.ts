import { Face, rgb, shade, type RGB } from "../../core/MeshBuilder";
import type { Rng } from "../../core/rng";
import { CITY } from "./config";
import { addCollider, type CityContext } from "./context";
import {
  band,
  columns,
  curtainWall,
  Facade,
  lobby,
  pane,
  parapet,
  punchedWindow,
  windowGrid,
  type Glazing,
} from "./facade";
import { SIDES, shrink, type Lot, type Rect, type Side } from "./layout";
import { PALETTE } from "./palette";
import { addBush } from "./props";

/** Buildings stand on the raised block surface. */
const BASE = CITY.curb;
const AO = 0.5;

const CURTAIN_STYLES = [
  { spacing: 1.6, gap: 0.12, spandrel: 0.35 }, // full glass
  { spacing: 3.2, gap: 0.1, spandrel: 1.4 }, // ribbon bands
  { spacing: 2.4, gap: 0.35, spandrel: 0.9 }, // gridded, with fins
] as const;

function solid(ctx: CityContext, r: Rect, y0: number, y1: number, color: RGB) {
  ctx.body.box(r.x0, y0, r.z0, r.x1, y1, r.z1, color, {
    skip: Face.NY,
    ao: y0 <= BASE + 0.01 ? AO : undefined,
  });
  addCollider(ctx, r.x0, y0, r.z0, r.x1, y1, r.z1);
}

function roofMembrane(ctx: CityContext, r: Rect, y: number, rng: Rng) {
  const color = shade(rng.pick(PALETTE.roofs), rng.range(0.92, 1.08));
  ctx.body.box(r.x0, y, r.z0, r.x1, y + 0.05, r.z1, color, { skip: Face.NY });
}

/** HVAC boxes, vents and the occasional water tank. */
function roofClutter(ctx: CityContext, r: Rect, y: number, rng: Rng, count = rng.int(1, 4)) {
  const inner = shrink(r, 1.6);
  if (inner.x1 - inner.x0 < 3 || inner.z1 - inner.z0 < 3) return;
  for (let i = 0; i < count; i++) {
    const w = rng.range(1.2, 3);
    const d = rng.range(1.2, 3);
    const x = rng.range(inner.x0, inner.x1 - w);
    const z = rng.range(inner.z0, inner.z1 - d);
    const color = rng.chance(0.5) ? PALETTE.metal : shade(PALETTE.roof, 1.25);
    ctx.body.box(x, y, z, x + w, y + rng.range(0.8, 1.8), z + d, color, { skip: Face.NY });
  }
  if (rng.chance(0.3)) {
    const x = rng.range(inner.x0, inner.x1 - 2.4);
    const z = rng.range(inner.z0, inner.z1 - 2.4);
    for (const [lx, lz] of [[0, 0], [2.2, 0], [0, 2.2], [2.2, 2.2]]) {
      ctx.body.box(x + lx, y, z + lz, x + lx + 0.2, y + 1.8, z + lz + 0.2, PALETTE.metal);
    }
    ctx.body.box(x - 0.1, y + 1.8, z - 0.1, x + 2.5, y + 4.4, z + 2.5, PALETTE.wood);
    ctx.body.box(x + 0.3, y + 4.4, z + 0.3, x + 2.1, y + 4.9, z + 2.1, shade(PALETTE.wood, 0.7), { skip: Face.NY });
  }
}

const AC_BODY = rgb("#c9c6bf");
const AC_GRILLE = rgb("#55585e");
const SOLAR = rgb("#1f2f4a");

/**
 * Lived-in facade clutter on a side wall: window AC units under some
 * windows and a drainpipe down one edge.
 */
function wallClutter(
  ctx: CityContext,
  f: Facade,
  rng: Rng,
  o: { y0: number; floors: number; floorH: number; spacing: number; margin: number; chance: number; top: number },
) {
  for (const u of columns(f.width, o.spacing, o.margin)) {
    for (let fl = 0; fl < o.floors; fl++) {
      if (!rng.chance(o.chance)) continue;
      const y = o.y0 + fl * o.floorH + 0.15;
      f.box(ctx.body, u - 0.4, y, u + 0.4, y + 0.5, 0, 0.45, AC_BODY, { skip: f.back });
      f.quad(ctx.body, u - 0.32, y + 0.08, u + 0.32, y + 0.42, 0.455, AC_GRILLE);
    }
  }
  const edge = rng.chance(0.5) ? 0.25 : f.width - 0.25;
  f.box(ctx.body, edge - 0.07, BASE, edge + 0.07, o.top, 0, 0.16, PALETTE.darkTrim, { skip: f.back });
}

/** Satellite dish (a slab on a stub, facing south-ish) and/or solar panel rows. */
function roofGear(ctx: CityContext, r: Rect, y: number, rng: Rng) {
  const inner = shrink(r, 1.4);
  if (inner.x1 - inner.x0 < 4 || inner.z1 - inner.z0 < 4) return;
  if (rng.chance(0.5)) {
    const x = rng.range(inner.x0, inner.x1);
    const z = rng.range(inner.z0, inner.z1);
    ctx.body.box(x - 0.06, y, z - 0.06, x + 0.06, y + 0.7, z + 0.06, PALETTE.metal, { skip: Face.NY });
    ctx.body.box(x - 0.5, y + 0.5, z + 0.06, x + 0.5, y + 1.4, z + 0.16, PALETTE.trim);
  }
  if (rng.chance(0.4)) {
    const x0 = rng.range(inner.x0, Math.max(inner.x0, inner.x1 - 5));
    const z0 = rng.range(inner.z0, Math.max(inner.z0, inner.z1 - 3));
    for (let i = 0; i < 3; i++) {
      const x = x0 + i * 1.75;
      if (x + 1.6 > inner.x1) break;
      ctx.body.box(x, y + 0.35, z0, x + 1.6, y + 0.42, z0 + 1.1, SOLAR);
      ctx.body.box(x + 0.05, y, z0 + 0.45, x + 0.15, y + 0.35, z0 + 0.65, PALETTE.metal, { skip: Face.NY });
    }
  }
}

function antenna(ctx: CityContext, x: number, z: number, y: number, h: number) {
  ctx.body.box(x - 0.15, y, z - 0.15, x + 0.15, y + h, z + 0.15, PALETTE.metal, { skip: Face.NY });
  ctx.lit.box(x - 0.25, y + h, z - 0.25, x + 0.25, y + h + 0.5, z + 0.25, PALETTE.beacon);
}

// ── Towers (downtown) ──────────────────────────────────────────────────────

export function tower(ctx: CityContext, r: Rect, height: number, rng: Rng, landmark = false) {
  const frame = shade(rng.pick(PALETTE.towerFrame), rng.range(0.92, 1.08));
  const glazing: Glazing = {
    glass: rng.pick(PALETTE.glass),
    litChance: landmark ? 0.3 : rng.range(0.12, 0.28),
  };
  const styleIndex = landmark ? 0 : rng.int(0, 2);
  const wall = CURTAIN_STYLES[styleIndex];
  const floorH = 3.8;
  const top = BASE + height;

  let shaft = r;
  let y = BASE;
  if (landmark || rng.chance(0.6)) {
    const ph = 7.6;
    const podiumColor = shade(rng.pick(PALETTE.concrete), 0.95);
    solid(ctx, r, BASE, BASE + ph, podiumColor);
    for (const side of SIDES) lobby(ctx, new Facade(side, r), BASE + 0.3, BASE + 4.6, rng);
    band(ctx.body, r, BASE + ph - 0.5, BASE + ph, 0.25, PALETTE.trim);
    shaft = shrink(r, rng.range(1.5, 3));
    y = BASE + ph;
  }

  const setbackAt = height > 55 && (landmark || rng.chance(0.55)) ? BASE + height * 0.62 : top;
  const sections: [Rect, number, number][] = [[shaft, y, setbackAt]];
  if (setbackAt < top) sections.push([shrink(shaft, 2.5), setbackAt, top]);

  for (const [s, y0, y1] of sections) {
    solid(ctx, s, y0, y1, frame);
    for (const side of SIDES) {
      const f = new Facade(side, s);
      let wy = y0;
      if (y0 <= BASE + 0.01) {
        lobby(ctx, f, BASE + 0.3, BASE + 4.4, rng);
        wy = BASE + 4.8;
      }
      curtainWall(ctx, f, wy, y1 - 1.2, floorH, glazing, wall, rng);
      if (styleIndex === 2) {
        const cols = columns(f.width, wall.spacing, 0.9);
        for (const u of [...cols.map((c) => c - wall.spacing / 2), cols[cols.length - 1] + wall.spacing / 2]) {
          f.box(ctx.body, u - 0.12, wy, u + 0.12, y1 - 1, 0, 0.45, frame, { skip: f.back | Face.NY });
        }
      }
    }
    band(ctx.body, s, y1 - 1, y1, 0.3, shade(frame, 0.85));
  }

  const crown = sections[sections.length - 1][0];
  if (landmark || rng.chance(0.35)) {
    const neon = rng.pick(PALETTE.neon);
    for (const side of SIDES) {
      const f = new Facade(side, crown);
      f.quad(ctx.lit, 0.4, top - 0.75, f.width - 0.4, top - 0.5, 0.31, neon);
    }
  }
  roofMembrane(ctx, shrink(crown, 0.3), top, rng);
  roofClutter(ctx, crown, top, rng);

  const cx = (crown.x0 + crown.x1) / 2;
  const cz = (crown.z0 + crown.z1) / 2;
  if (landmark) {
    const spire = shrink(crown, 4);
    ctx.body.box(spire.x0, top, spire.z0, spire.x1, top + 6, spire.z1, shade(frame, 0.8), { skip: Face.NY });
    for (const side of SIDES) {
      const f = new Facade(side, spire);
      f.quad(ctx.lit, 0.3, top + 1, f.width - 0.3, top + 5, 0.03, shade(PALETTE.neon[0], 0.7));
    }
    antenna(ctx, cx, cz, top + 6, 24);
  } else if (height > 60 && rng.chance(0.6)) {
    antenna(ctx, cx + rng.range(-2, 2), cz + rng.range(-2, 2), top, rng.range(8, 16));
  }
}

// ── Office blocks ──────────────────────────────────────────────────────────

export function office(ctx: CityContext, lot: Lot, height: number, rng: Rng) {
  const front = rng.pick(lot.fronts);
  const r = shrink(lot, rng.range(0.4, 1.2));
  const color = shade(rng.pick(PALETTE.concrete), rng.range(0.9, 1.05));
  const trim = rng.chance(0.5) ? PALETTE.darkTrim : shade(color, 0.78);
  const groundH = 4.6;
  const floorH = 3.6;
  const floors = Math.max(2, Math.floor((height - groundH) / floorH));
  const top = BASE + groundH + floors * floorH;
  const glazing: Glazing = { glass: rng.pick(PALETTE.glass), litChance: rng.range(0.15, 0.35) };
  const w = rng.pick([1.4, 1.8, 2.2]);
  const spacing = w + rng.range(1, 1.6);

  solid(ctx, r, BASE, top, color);
  for (const side of SIDES) {
    const f = new Facade(side, r);
    if (side === front) {
      lobby(ctx, f, BASE + 0.3, BASE + 3.8, rng);
      const cw = Math.min(6, f.width * 0.5);
      f.box(ctx.body, f.width / 2 - cw / 2, BASE + 3.9, f.width / 2 + cw / 2, BASE + 4.15, 0, 1.8, PALETTE.darkTrim, { skip: f.back });
    } else {
      windowGrid(ctx, f, {
        y0: BASE, floors: 1, floorH: groundH, sillH: 1.1, spacing, margin: 1.2,
        style: { w, h: 2.2, frame: trim }, glazing, rng,
      });
    }
    windowGrid(ctx, f, {
      y0: BASE + groundH, floors, floorH, sillH: 0.8, spacing, margin: 1.2,
      style: { w, h: 2, frame: trim }, glazing, rng,
    });
    if (side !== front) {
      wallClutter(ctx, f, rng, { y0: BASE + groundH, floors, floorH, spacing, margin: 1.2, chance: 0.07, top });
    }
  }

  band(ctx.body, r, BASE + groundH - 0.3, BASE + groundH, 0.2, trim);
  if (rng.chance(0.6)) {
    for (let fl = 1; fl < floors; fl++) {
      const ly = BASE + groundH + fl * floorH;
      band(ctx.body, r, ly - 0.08, ly + 0.1, 0.12, trim);
    }
  }
  parapet(ctx.body, r, top, 0.9, 0.3, color);
  roofMembrane(ctx, shrink(r, 0.3), top, rng);
  roofClutter(ctx, r, top, rng);
}

// ── Apartments (residential) ───────────────────────────────────────────────

function insetFront(lot: Rect, side: Side, by: number): Rect {
  const r = { ...lot };
  if (side === "n") r.z0 += by;
  if (side === "s") r.z1 -= by;
  if (side === "w") r.x0 += by;
  if (side === "e") r.x1 -= by;
  return r;
}

export function apartment(ctx: CityContext, lot: Lot, floors: number, rng: Rng) {
  const front = rng.pick(lot.fronts);
  const r = insetFront(shrink(lot, 0.8), front, 1.8);
  const color = shade(rng.pick(PALETTE.masonry), rng.range(0.9, 1.06));
  const trim = rng.chance(0.7) ? PALETTE.trim : PALETTE.darkTrim;
  const rail = rng.chance(0.5) ? PALETTE.metal : PALETTE.trim;
  const groundH = 3.4;
  const floorH = 3.2;
  const top = BASE + groundH + (floors - 1) * floorH + 0.4;
  const glazing: Glazing = { glass: rng.pick(PALETTE.glass), litChance: 0.32 };
  const spacing = rng.pick([2.8, 3.2, 3.6]);
  const win = { w: 1.2, h: 1.6, frame: trim, sill: trim };
  const balconies = rng.chance(0.8);
  const parity = rng.int(0, 1);

  solid(ctx, r, BASE, top, color);
  for (const side of SIDES) {
    const f = new Facade(side, r);
    const cols = columns(f.width, spacing, 1.2);
    const doorIndex = side === front ? Math.floor(cols.length / 2) : -1;

    cols.forEach((u, k) => {
      if (k === doorIndex) {
        f.quad(ctx.body, u - 0.8, BASE, u + 0.8, BASE + 2.5, 0.03, PALETTE.door);
        f.quad(ctx.lit, u - 0.5, BASE + 1.4, u + 0.5, BASE + 2.2, 0.04, PALETTE.lobby);
        f.box(ctx.body, u - 1.4, BASE + 2.75, u + 1.4, BASE + 2.95, 0, 1.3, trim, { skip: f.back });
        f.box(ctx.body, u - 1.2, BASE, u + 1.2, BASE + 0.15, 0, 0.7, PALETTE.curb, { skip: f.back | Face.NY });
      } else {
        punchedWindow(ctx, f, u, BASE + 1.1, win, glazing, rng);
      }
    });

    for (let fl = 1; fl < floors; fl++) {
      const y = BASE + groundH + (fl - 1) * floorH;
      cols.forEach((u, k) => {
        if (side === front && balconies && k % 2 === parity) {
          pane(ctx, f, u - 0.7, y + 0.15, u + 0.7, y + 2.45, glazing, rng);
          f.box(ctx.body, u - 1.25, y - 0.1, u + 1.25, y + 0.12, 0, 1.3, trim);
          f.box(ctx.body, u - 1.25, y + 0.12, u + 1.25, y + 1.05, 1.22, 1.3, rail);
          f.box(ctx.body, u - 1.25, y + 0.12, u - 1.17, y + 1.05, 0, 1.22, rail, { skip: f.back });
          f.box(ctx.body, u + 1.17, y + 0.12, u + 1.25, y + 1.05, 0, 1.22, rail, { skip: f.back });
        } else {
          punchedWindow(ctx, f, u, y + 0.9, win, glazing, rng);
        }
      });
    }

    if (side !== front) {
      wallClutter(ctx, f, rng, { y0: BASE + groundH, floors: floors - 1, floorH, spacing, margin: 1.2, chance: 0.14, top });
    }

    // Shrubs in the front garden strip.
    if (side === front) {
      for (let u = 1.5; u < f.width - 1.5; u += rng.range(1.8, 3)) {
        if (Math.abs(u - (cols[doorIndex] ?? -99)) < 2) continue;
        if (!rng.chance(0.7)) continue;
        const p = f.point(u, BASE, 0.9);
        const s = rng.range(0.7, 1.2);
        addBush(ctx, p[0], BASE, p[2], s, s * 0.8, s, shade(rng.pick(PALETTE.foliage), 0.95));
      }
    }
  }

  band(ctx.body, r, BASE + groundH - 0.25, BASE + groundH, 0.12, trim);
  band(ctx.body, r, top - 0.45, top, 0.3, trim);
  parapet(ctx.body, r, top, 0.5, 0.25, color);
  roofMembrane(ctx, shrink(r, 0.25), top, rng);
  const sx = rng.range(r.x0 + 2, r.x1 - 4.5);
  const sz = rng.range(r.z0 + 2, r.z1 - 4.5);
  ctx.body.box(sx, top, sz, sx + 2.5, top + 2.6, sz + 2.2, shade(color, 0.9), { skip: Face.NY });
  roofClutter(ctx, r, top, rng, rng.int(0, 2));
  roofGear(ctx, r, top, rng);
}

// ── Shops (street-level retail, 1–3 storeys) ───────────────────────────────

export function shop(ctx: CityContext, lot: Lot, floors: number, rng: Rng) {
  const r = shrink(lot, 0.2);
  const color = shade(rng.pick(PALETTE.masonry), rng.range(0.9, 1.06));
  const trim = rng.chance(0.6) ? PALETTE.trim : PALETTE.darkTrim;
  const groundH = 4.4;
  const floorH = 3.2;
  const top = BASE + groundH + (floors - 1) * floorH + 0.6;
  const glazing: Glazing = { glass: rng.pick(PALETTE.glass), litChance: 0.35 };
  const win = { w: 1.3, h: 1.6, frame: trim, sill: trim };

  solid(ctx, r, BASE, top, color);
  for (const side of SIDES) {
    const f = new Facade(side, r);
    const isFront = lot.fronts.includes(side);
    if (isFront) {
      const bay = 4.2;
      const awning = rng.pick(PALETTE.awnings);
      const alt = rng.chance(0.5) ? rng.pick(PALETTE.awnings) : awning;
      columns(f.width, bay, 0.6).forEach((u, k) => {
        const c = k % 2 ? alt : awning;
        f.quad(ctx.lit, u - bay / 2 + 0.3, BASE + 0.6, u + bay / 2 - 0.3, BASE + 3.2, 0.03, shade(PALETTE.lobby, rng.range(0.65, 1)));
        f.box(ctx.body, u - bay / 2 + 0.1, BASE + 3.45, u + bay / 2 - 0.1, BASE + 3.65, 0, 1.5, c, { skip: f.back });
        f.box(ctx.body, u - bay / 2 + 0.1, BASE + 3.1, u + bay / 2 - 0.1, BASE + 3.45, 1.4, 1.5, shade(c, 0.85), { skip: f.back | Face.PY });
      });
      if (rng.chance(0.85)) {
        const sw = Math.min(9, f.width * 0.55);
        const u0 = f.width / 2 - sw / 2;
        f.box(ctx.body, u0 - 0.25, BASE + 3.8, u0 + sw + 0.25, BASE + 4.4, 0, 0.12, PALETTE.darkTrim, { skip: f.back });
        f.quad(ctx.lit, u0, BASE + 3.92, u0 + sw, BASE + 4.28, 0.13, rng.pick(PALETTE.neon));
      }
      if (floors > 1 && rng.chance(0.35)) {
        // Vertical blade sign near a corner.
        const u = rng.chance(0.5) ? 0.8 : f.width - 0.8;
        f.box(ctx.lit, u - 0.1, BASE + groundH + 0.3, u + 0.1, top - 0.8, 0.1, 1.1, rng.pick(PALETTE.neon));
      }
    }
    if (floors > 1) {
      windowGrid(ctx, f, {
        y0: BASE + groundH, floors: floors - 1, floorH, sillH: 0.9,
        spacing: isFront ? 3 : 4.5, margin: 1.2, style: win, glazing, rng,
      });
    }
  }

  band(ctx.body, r, BASE + groundH - 0.35, BASE + groundH - 0.1, 0.15, trim);
  band(ctx.body, r, top - 0.4, top, 0.25, trim);
  parapet(ctx.body, r, top, 0.6, 0.25, color);
  roofMembrane(ctx, shrink(r, 0.25), top, rng);
  roofClutter(ctx, r, top, rng, rng.int(1, 2));
  roofGear(ctx, r, top, rng);

  if (rng.chance(0.3)) {
    // Rooftop billboard facing the main street.
    const f = new Facade(lot.fronts[0], r);
    const uc = f.width / 2;
    for (const lx of [-2.4, 2.4]) {
      f.box(ctx.body, uc + lx - 0.12, top, uc + lx + 0.12, top + 1.5, -2.6, -2.36, PALETTE.metal);
    }
    f.box(ctx.body, uc - 3.6, top + 1.5, uc + 3.6, top + 4.8, -2.7, -2.4, PALETTE.darkTrim);
    f.quad(ctx.lit, uc - 3.4, top + 1.7, uc + 3.4, top + 4.6, -2.39, shade(rng.pick(PALETTE.neon), 0.55));
  }
}
