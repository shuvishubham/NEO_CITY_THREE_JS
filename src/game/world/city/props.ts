import { PlaneGeometry, type BufferGeometry } from "three";
import { MeshBuilder, rgb, shade, type RGB } from "../../core/MeshBuilder";
import type { Rng } from "../../core/rng";
import { addPropCollider, type CityContext } from "./context";
import { PALETTE } from "./palette";

const WHITE: RGB = [1, 1, 1];

// ── Shared prop geometries (local space, origin at ground contact) ─────────

/** 1×1×1 box with its base at the origin; scaled per instance. */
export function unitBoxGeometry(): BufferGeometry {
  const b = new MeshBuilder();
  b.box(-0.5, 0, -0.5, 0.5, 1, 0.5, WHITE);
  return b.build();
}

/** 1×1×1 box centred on the origin (foliage voxels, signal lamps). */
export function centeredBoxGeometry(): BufferGeometry {
  const b = new MeshBuilder();
  b.box(-0.5, -0.5, -0.5, 0.5, 0.5, 0.5, WHITE);
  return b.build();
}

/** Street light whose arm reaches along local +z (towards the road). */
export function streetlightGeometry() {
  const body = new MeshBuilder();
  body.box(-0.22, 0, -0.22, 0.22, 0.5, 0.22, PALETTE.metal);
  body.box(-0.08, 0.5, -0.08, 0.08, 6.4, 0.08, PALETTE.metal);
  body.box(-0.06, 6.1, -0.06, 0.06, 6.24, 1.9, PALETTE.metal);
  body.box(-0.26, 5.95, 1.42, 0.26, 6.16, 2.16, PALETTE.darkTrim);
  const lamp = new MeshBuilder();
  lamp.box(-0.2, 5.89, 1.5, 0.2, 5.95, 2.08, WHITE);
  return { body: body.build(), lamp: lamp.build() };
}

/** Bench facing local +z. */
export function benchGeometry(): BufferGeometry {
  const b = new MeshBuilder();
  b.box(-0.9, 0.42, -0.22, 0.9, 0.5, 0.22, PALETTE.wood);
  b.box(-0.9, 0.56, -0.28, 0.9, 0.96, -0.2, PALETTE.wood);
  b.box(-0.8, 0, -0.22, -0.7, 0.42, 0.22, PALETTE.metal);
  b.box(0.7, 0, -0.22, 0.8, 0.42, 0.22, PALETTE.metal);
  b.box(-0.8, 0.42, -0.26, -0.7, 0.96, -0.2, PALETTE.metal);
  b.box(0.7, 0.42, -0.26, 0.8, 0.96, -0.2, PALETTE.metal);
  return b.build();
}

export function hydrantGeometry(): BufferGeometry {
  const b = new MeshBuilder();
  b.box(-0.2, 0, -0.2, 0.2, 0.08, 0.2, PALETTE.metal);
  b.box(-0.15, 0.08, -0.15, 0.15, 0.58, 0.15, PALETTE.hydrant);
  b.box(-0.11, 0.58, -0.11, 0.11, 0.74, 0.11, shade(PALETTE.hydrant, 0.85));
  b.box(-0.26, 0.32, -0.06, 0.26, 0.42, 0.06, shade(PALETTE.hydrant, 0.75));
  return b.build();
}

/** Traffic signal: pole with an arm along local +z and a hanging head. */
export function trafficLightGeometry(): BufferGeometry {
  const b = new MeshBuilder();
  b.box(-0.2, 0, -0.2, 0.2, 0.4, 0.2, PALETTE.metal);
  b.box(-0.09, 0.4, -0.09, 0.09, 5.6, 0.09, PALETTE.metal);
  b.box(-0.07, 5.35, 0, 0.07, 5.5, 3.8, PALETTE.metal);
  b.box(-0.25, 4.05, 3.1, 0.25, 5.25, 3.5, PALETTE.darkTrim);
  b.box(-0.2, 2.4, 0.09, 0.2, 3.0, 0.4, PALETTE.darkTrim);
  return b.build();
}

/** Litter bin: dark green body, lid and a band. */
export function binGeometry(): BufferGeometry {
  const b = new MeshBuilder();
  b.box(-0.24, 0, -0.24, 0.24, 0.85, 0.24, rgb("#2f4a3a"));
  b.box(-0.27, 0.85, -0.27, 0.27, 0.95, 0.27, rgb("#24382d"));
  b.box(-0.25, 0.55, -0.25, 0.25, 0.62, 0.25, PALETTE.metal);
  return b.build();
}

/**
 * Grass tuft: a handful of thin crossed blades (the voxel-game way to do
 * foliage), dark at the root and lighter at the tip. Drawn double-sided;
 * normals point up so both faces light like the ground they grow from.
 */
export function grassGeometry(): BufferGeometry {
  const b = new MeshBuilder();
  const blades: [number, number, number, number][] = [
    // angle, offset x, offset z, height
    [0.2, 0, 0, 0.42],
    [1.3, 0.09, 0.05, 0.34],
    [2.4, -0.08, 0.06, 0.38],
    [0.9, -0.04, -0.1, 0.3],
    [2.0, 0.07, -0.08, 0.27],
  ];
  const root = 0.5;
  for (const [a, ox, oz, h] of blades) {
    const x = Math.cos(a) * 0.045;
    const z = Math.sin(a) * 0.045;
    // Tips lean slightly outward for a softer silhouette.
    const lean = 0.05;
    b.quad(
      [ox - x, 0, oz - z],
      [ox + x, 0, oz + z],
      [ox + x + ox * lean * 4, h, oz + z + oz * lean * 4],
      [ox - x + ox * lean * 4, h, oz - z + oz * lean * 4],
      [0, 1, 0],
      WHITE,
      [root, root, 1.1, 1.1],
    );
  }
  return b.build();
}

/** Flat unit quad with UVs (for textured decals like light pools). */
export function decalGeometry(): BufferGeometry {
  return new PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
}

// ── Placement helpers ──────────────────────────────────────────────────────

/** Voxel tree: a trunk plus a cluster of foliage cubes. */
export function addTree(ctx: CityContext, x: number, y: number, z: number, rng: Rng, size = 1) {
  const conifer = rng.chance(0.25);
  const trunkH = (conifer ? 1.4 : rng.range(2, 2.8)) * size;
  ctx.inst.trunk.add(x, y, z, { scale: [0.34 * size, trunkH, 0.34 * size], color: PALETTE.trunk });
  addPropCollider(ctx, x, y, z, 0.2 * size, trunkH + 0.6 * size, 0.2 * size);

  const autumn = rng.chance(0.08);
  const base = autumn ? rng.pick(PALETTE.autumn) : rng.pick(PALETTE.foliage);
  const leaf = () => shade(base, rng.range(0.86, 1.12));

  if (conifer) {
    let w = 2.6 * size;
    let ty = y + trunkH;
    for (let i = 0; i < 4; i++) {
      const h = 1.1 * size;
      ctx.inst.foliage.add(x, ty + h / 2, z, { scale: [w, h, w], color: leaf() });
      ty += h * 0.85;
      w *= 0.7;
    }
    return;
  }

  const s = rng.range(2.2, 2.8) * size;
  ctx.inst.foliage.add(x, y + trunkH + s * 0.4, z, { scale: [s, s * 0.9, s], color: leaf() });
  const extra = rng.int(2, 4);
  for (let i = 0; i < extra; i++) {
    const e = rng.range(1.1, 1.6) * size;
    ctx.inst.foliage.add(
      x + rng.range(-0.9, 0.9) * size,
      y + trunkH + rng.range(-0.1, 1.2) * size,
      z + rng.range(-0.9, 0.9) * size,
      { scale: [e, e, e], color: leaf() },
    );
  }
}

export function addBush(ctx: CityContext, x: number, y: number, z: number, sx: number, sy: number, sz: number, color: RGB) {
  ctx.inst.foliage.add(x, y + sy / 2, z, { scale: [sx, sy, sz], color });
  // Hedges and big shrubs block; flower beds and small bushes can be walked through.
  if (sy >= 0.75) addPropCollider(ctx, x, y, z, sx / 2, sy, sz / 2);
}

export function addStreetlight(ctx: CityContext, x: number, y: number, z: number, rotY: number, scale = 1) {
  const s: RGB = [scale, scale, scale];
  ctx.inst.lightBody.add(x, y, z, { rotY, scale: s });
  ctx.inst.lightLamp.add(x, y, z, { rotY, scale: s, color: PALETTE.lamp });
  // Pool of light on the ground under the lamp head (shown at night).
  const reach = 1.8 * scale;
  const r = 6.5 * scale;
  ctx.inst.lightPool.add(x + Math.sin(rotY) * reach, y + 0.06, z + Math.cos(rotY) * reach, { scale: [r, 1, r] });
  addPropCollider(ctx, x, y, z, 0.22 * scale, 6.4 * scale, 0.22 * scale);
}

export function addBench(ctx: CityContext, x: number, y: number, z: number, rotY: number) {
  ctx.inst.bench.add(x, y, z, { rotY });
  const across = Math.abs(Math.sin(rotY)) > 0.5;
  addPropCollider(ctx, x, y, z, across ? 0.28 : 0.9, 0.96, across ? 0.9 : 0.28);
}

export function addHydrant(ctx: CityContext, x: number, y: number, z: number, rotY: number) {
  ctx.inst.hydrant.add(x, y, z, { rotY });
  addPropCollider(ctx, x, y, z, 0.2, 0.74, 0.2);
}

export function addTrafficLight(ctx: CityContext, x: number, y: number, z: number, rotY: number) {
  ctx.inst.trafficBody.add(x, y, z, { rotY });
  addPropCollider(ctx, x, y, z, 0.2, 5.6, 0.2);
  // The arm reaches over the road it controls: arm along ±z → road along x.
  ctx.signals.push({ x, y, z, rotY, axis: Math.abs(Math.sin(rotY)) < 0.5 ? "x" : "z" });
}

/** Lamp offset inside the signal head (3.3 m along the arm) for a light state. */
export const SIGNAL_LAMP = { along: 3.3, red: 4.95, amber: 4.65, green: 4.35 } as const;

const GRASS_TONES: RGB[] = [rgb("#5f8f42"), rgb("#6f9c4a"), rgb("#7aa552"), rgb("#558a3c"), rgb("#86ad58")];
const FLOWER_TONES: RGB[] = [rgb("#e8d24a"), rgb("#e86f8a"), rgb("#f2f0e6"), rgb("#9a7be0")];

/** A grass tuft (sometimes a flowering one) at a random size and turn. */
export function addGrass(ctx: CityContext, x: number, y: number, z: number, rng: Rng) {
  const flower = rng.chance(0.06);
  const s = rng.range(0.8, 1.4) * (flower ? 0.6 : 1);
  ctx.inst.grass.add(x, y, z, {
    rotY: rng.range(0, Math.PI),
    scale: [s, rng.range(0.8, 1.5) * (flower ? 0.7 : 1), s],
    color: shade(flower ? rng.pick(FLOWER_TONES) : rng.pick(GRASS_TONES), rng.range(0.9, 1.1)),
  });
}

export function addBin(ctx: CityContext, x: number, y: number, z: number) {
  ctx.inst.bin.add(x, y, z);
  addPropCollider(ctx, x, y, z, 0.27, 0.95, 0.27);
}
