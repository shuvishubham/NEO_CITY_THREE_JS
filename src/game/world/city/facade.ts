import { Face, shade, type BoxOptions, type MeshBuilder, type RGB } from "../../core/MeshBuilder";
import type { Rng } from "../../core/rng";
import type { CityContext } from "./context";
import type { Rect, Side } from "./layout";
import { PALETTE } from "./palette";

/**
 * 2D coordinate frame on one wall of a rectangular footprint:
 * u runs left→right as seen from outside, y is world height,
 * d is distance out from the wall (negative = into the building).
 */
export class Facade {
  readonly width: number;
  readonly normal: RGB;
  /** Face flag pointing into the wall (hidden on attached boxes). */
  readonly back: number;
  /** Face flags for the left/right ends of attached boxes. */
  readonly ends: number;

  constructor(
    readonly side: Side,
    private readonly r: Rect,
  ) {
    const ns = side === "n" || side === "s";
    this.width = ns ? r.x1 - r.x0 : r.z1 - r.z0;
    this.normal =
      side === "s" ? [0, 0, 1] : side === "n" ? [0, 0, -1] : side === "e" ? [1, 0, 0] : [-1, 0, 0];
    this.back = { s: Face.NZ, n: Face.PZ, e: Face.NX, w: Face.PX }[side];
    this.ends = ns ? Face.PX | Face.NX : Face.PZ | Face.NZ;
  }

  point(u: number, y: number, d: number): RGB {
    const r = this.r;
    switch (this.side) {
      case "s":
        return [r.x0 + u, y, r.z1 + d];
      case "n":
        return [r.x1 - u, y, r.z0 - d];
      case "e":
        return [r.x1 + d, y, r.z1 - u];
      case "w":
        return [r.x0 - d, y, r.z0 + u];
    }
  }

  quad(b: MeshBuilder, u0: number, y0: number, u1: number, y1: number, d: number, color: RGB) {
    b.quad(
      this.point(u0, y0, d),
      this.point(u1, y0, d),
      this.point(u1, y1, d),
      this.point(u0, y1, d),
      this.normal,
      color,
    );
  }

  box(
    b: MeshBuilder,
    u0: number,
    y0: number,
    u1: number,
    y1: number,
    d0: number,
    d1: number,
    color: RGB,
    opts?: BoxOptions,
  ) {
    const a = this.point(u0, y0, d0);
    const c = this.point(u1, y1, d1);
    b.box(
      Math.min(a[0], c[0]),
      y0,
      Math.min(a[2], c[2]),
      Math.max(a[0], c[0]),
      y1,
      Math.max(a[2], c[2]),
      color,
      opts,
    );
  }
}

/** Evenly spaced column centres across a facade, centred, with side margins. */
export function columns(width: number, spacing: number, margin: number): number[] {
  const n = Math.max(1, Math.floor((width - 2 * margin) / spacing));
  const start = (width - n * spacing) / 2 + spacing / 2;
  return Array.from({ length: n }, (_, k) => start + k * spacing);
}

export interface Glazing {
  glass: RGB;
  /** Probability a window is lit (golden-hour occupancy). */
  litChance: number;
}

/** A single glass pane: reflective glass, or a warm lit window. */
export function pane(
  ctx: CityContext,
  f: Facade,
  u0: number,
  y0: number,
  u1: number,
  y1: number,
  g: Glazing,
  rng: Rng,
  d = 0.03,
) {
  if (rng.chance(g.litChance)) {
    f.quad(ctx.lit, u0, y0, u1, y1, d, shade(rng.pick(PALETTE.windowLit), rng.range(0.8, 1.1)));
  } else {
    f.quad(ctx.glass, u0, y0, u1, y1, d, shade(g.glass, rng.range(0.8, 1.2)));
  }
}

export interface WindowStyle {
  w: number;
  h: number;
  frame?: RGB;
  sill?: RGB;
}

/** Framed punched window with an optional projecting sill. */
export function punchedWindow(
  ctx: CityContext,
  f: Facade,
  u: number,
  y: number,
  s: WindowStyle,
  g: Glazing,
  rng: Rng,
) {
  const x0 = u - s.w / 2;
  const x1 = u + s.w / 2;
  if (s.frame) f.quad(ctx.body, x0 - 0.12, y - 0.12, x1 + 0.12, y + s.h + 0.12, 0.015, s.frame);
  pane(ctx, f, x0, y, x1, y + s.h, g, rng);
  if (s.sill) {
    f.box(ctx.body, x0 - 0.18, y - 0.26, x1 + 0.18, y - 0.12, 0, 0.16, s.sill, { skip: f.back | f.ends });
  }
}

/** Grid of punched windows over several floors. */
export function windowGrid(
  ctx: CityContext,
  f: Facade,
  opts: {
    y0: number;
    floors: number;
    floorH: number;
    sillH: number;
    spacing: number;
    margin: number;
    style: WindowStyle;
    glazing: Glazing;
    rng: Rng;
  },
) {
  const cols = columns(f.width, opts.spacing, opts.margin);
  for (let fl = 0; fl < opts.floors; fl++) {
    const y = opts.y0 + fl * opts.floorH + opts.sillH;
    for (const u of cols) punchedWindow(ctx, f, u, y, opts.style, opts.glazing, opts.rng);
  }
}

/** Glass curtain wall: panels separated by mullions and floor spandrels. */
export function curtainWall(
  ctx: CityContext,
  f: Facade,
  y0: number,
  y1: number,
  floorH: number,
  g: Glazing,
  wall: { spacing: number; gap: number; spandrel: number },
  rng: Rng,
) {
  const cols = columns(f.width, wall.spacing, 0.9);
  const half = (wall.spacing - wall.gap) / 2;
  for (let y = y0; y + floorH <= y1 + 0.01; y += floorH) {
    for (const u of cols) pane(ctx, f, u - half, y + wall.spandrel, u + half, y + floorH - 0.12, g, rng);
  }
}

/** Lit ground-floor glazing (lobbies, shopfronts). */
export function lobby(ctx: CityContext, f: Facade, y0: number, y1: number, rng: Rng, spacing = 3) {
  for (const u of columns(f.width, spacing, 0.8)) {
    f.quad(ctx.lit, u - spacing / 2 + 0.2, y0, u + spacing / 2 - 0.2, y1, 0.03, shade(PALETTE.lobby, rng.range(0.7, 1)));
  }
}

/** Slab slightly larger than the footprint: cornices, string courses, caps. */
export function band(b: MeshBuilder, r: Rect, y0: number, y1: number, out: number, color: RGB) {
  b.box(r.x0 - out, y0, r.z0 - out, r.x1 + out, y1, r.z1 + out, color);
}

export function parapet(b: MeshBuilder, r: Rect, y: number, h: number, t: number, color: RGB) {
  b.box(r.x0, y, r.z0, r.x1, y + h, r.z0 + t, color, { skip: Face.NY });
  b.box(r.x0, y, r.z1 - t, r.x1, y + h, r.z1, color, { skip: Face.NY });
  b.box(r.x0, y, r.z0 + t, r.x0 + t, y + h, r.z1 - t, color, { skip: Face.NY | Face.PZ | Face.NZ });
  b.box(r.x1 - t, y, r.z0 + t, r.x1, y + h, r.z1 - t, color, { skip: Face.NY | Face.PZ | Face.NZ });
}
