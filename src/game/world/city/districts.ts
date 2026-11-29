import { Face, rgb, shade } from "../../core/MeshBuilder";
import type { Rng } from "../../core/rng";
import { apartment, office, shop, tower } from "./buildings";
import { CITY } from "./config";
import { addCollider, type CityContext } from "./context";
import { shrink, type Block } from "./layout";
import { PALETTE } from "./palette";
import { addBench, addBush, addGrass, addStreetlight, addTree } from "./props";

const BASE = CITY.curb;
const SURFACE = BASE + 0.02;

/** Fills a block's interior according to its district. */
export function buildDistrict(ctx: CityContext, block: Block, rng: Rng) {
  switch (block.district) {
    case "park":
      return park(ctx, block, rng);
    case "landmark":
      return landmark(ctx, block, rng);
    case "downtown":
      for (const lot of block.lots) {
        const area = (lot.x1 - lot.x0) * (lot.z1 - lot.z0);
        if (area > 450 || rng.chance(0.5)) tower(ctx, shrink(lot, rng.range(1.5, 3)), rng.range(45, 92), rng);
        else office(ctx, lot, rng.range(26, 44), rng);
      }
      return;
    case "commercial":
      for (const lot of block.lots) {
        if (rng.chance(0.5)) shop(ctx, lot, rng.int(1, 3), rng);
        else office(ctx, lot, rng.range(16, 34), rng);
      }
      return;
    case "residential": {
      const first = ctx.colliders.length;
      for (const lot of block.lots) {
        if (rng.chance(0.75)) apartment(ctx, lot, rng.int(4, 8), rng);
        else shop(ctx, lot, rng.int(2, 3), rng);
      }
      // Grass on the lawns around the buildings (not under them).
      const masses = ctx.colliders.slice(first).filter((c) => c.half[1] > 1.5 && !c.prop);
      const r = block.inner;
      for (let i = 0; i < 160; i++) {
        const x = rng.range(r.x0 + 0.3, r.x1 - 0.3);
        const z = rng.range(r.z0 + 0.3, r.z1 - 0.3);
        if (masses.some((c) => Math.abs(x - c.center[0]) < c.half[0] + 0.3 && Math.abs(z - c.center[2]) < c.half[2] + 0.3)) continue;
        addGrass(ctx, x, SURFACE, z, rng);
      }
      return;
    }
  }
}

/** Central landmark tower on a paved plaza with planters. */
function landmark(ctx: CityContext, block: Block, rng: Rng) {
  const r = block.inner;
  const cx = (r.x0 + r.x1) / 2;
  const cz = (r.z0 + r.z1) / 2;
  const half = 11;
  tower(ctx, { x0: cx - half, z0: cz - half, x1: cx + half, z1: cz + half }, 122, rng, true);

  const ring = (r.x1 - r.x0) / 2 - 2.2;
  for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
    const px = cx + sx * ring;
    const pz = cz + sz * ring;
    ctx.body.box(px - 1.4, BASE, pz - 1.4, px + 1.4, BASE + 0.6, pz + 1.4, PALETTE.curb, { skip: Face.NY, ao: 0.6 });
    addCollider(ctx, px - 1.4, BASE, pz - 1.4, px + 1.4, BASE + 0.6, pz + 1.4);
    ctx.ground.box(px - 1.2, BASE + 0.6, pz - 1.2, px + 1.2, BASE + 0.62, pz + 1.2, PALETTE.soil, { skip: Face.NY });
    addTree(ctx, px, BASE + 0.6, pz, rng, 1.1);
  }
  for (const [x, z, rot] of [
    [cx, r.z0 + 1.6, 0],
    [cx, r.z1 - 1.6, Math.PI],
    [r.x0 + 1.6, cz, Math.PI / 2],
    [r.x1 - 1.6, cz, -Math.PI / 2],
  ]) {
    addBench(ctx, x - 3, SURFACE, z, rot);
    addBench(ctx, x + 3, SURFACE, z, rot);
  }
}

/** Park: lawn, crossing paths, a fountain, trees, hedges and flower beds. */
function park(ctx: CityContext, block: Block, rng: Rng) {
  const r = block.inner;
  const cx = (r.x0 + r.x1) / 2;
  const cz = (r.z0 + r.z1) / 2;
  const pathW = 3.2;
  const y = SURFACE + 0.015;
  const flat = (x0: number, z0: number, x1: number, z1: number, color = PALETTE.path) =>
    ctx.ground.quad([x0, y, z1], [x1, y, z1], [x1, y, z0], [x0, y, z0], [0, 1, 0], color);

  flat(cx - pathW / 2, r.z0, cx + pathW / 2, r.z1);
  flat(r.x0, cz - pathW / 2, r.x1, cz + pathW / 2);

  // Fountain: stone basin, water, pedestal and upper bowl.
  const b = 4.5;
  const stone = PALETTE.curb;
  const wall = 0.45;
  ctx.body.box(cx - b, BASE, cz - b, cx + b, BASE + 0.7, cz - b + wall, stone, { skip: Face.NY, ao: 0.6 });
  ctx.body.box(cx - b, BASE, cz + b - wall, cx + b, BASE + 0.7, cz + b, stone, { skip: Face.NY, ao: 0.6 });
  ctx.body.box(cx - b, BASE, cz - b + wall, cx - b + wall, BASE + 0.7, cz + b - wall, stone, { skip: Face.NY, ao: 0.6 });
  ctx.body.box(cx + b - wall, BASE, cz - b + wall, cx + b, BASE + 0.7, cz + b - wall, stone, { skip: Face.NY, ao: 0.6 });
  addCollider(ctx, cx - b, BASE, cz - b, cx + b, BASE + 0.7, cz - b + wall);
  addCollider(ctx, cx - b, BASE, cz + b - wall, cx + b, BASE + 0.7, cz + b);
  addCollider(ctx, cx - b, BASE, cz - b + wall, cx - b + wall, BASE + 0.7, cz + b - wall);
  addCollider(ctx, cx + b - wall, BASE, cz - b + wall, cx + b, BASE + 0.7, cz + b - wall);
  addCollider(ctx, cx - 0.6, BASE, cz - 0.6, cx + 0.6, BASE + 2.2, cz + 0.6);
  addCollider(ctx, cx - 1.6, BASE + 2.2, cz - 1.6, cx + 1.6, BASE + 2.6, cz + 1.6);
  ctx.water.box(cx - b + wall, BASE, cz - b + wall, cx + b - wall, BASE + 0.5, cz + b - wall, PALETTE.water, { skip: Face.NY });
  ctx.body.box(cx - 0.6, BASE + 0.5, cz - 0.6, cx + 0.6, BASE + 2.2, cz + 0.6, stone, { skip: Face.NY });
  ctx.body.box(cx - 1.6, BASE + 2.2, cz - 1.6, cx + 1.6, BASE + 2.6, cz + 1.6, stone);
  ctx.water.box(cx - 1.35, BASE + 2.6, cz - 1.35, cx + 1.35, BASE + 2.62, cz + 1.35, PALETTE.water, { skip: Face.NY });
  ctx.water.box(cx - 0.25, BASE + 2.6, cz - 0.25, cx + 0.25, BASE + 3.6, cz + 0.25, shade(PALETTE.water, 1.4), { skip: Face.NY });

  // Four lawns between the paths.
  const quads = [
    { x0: r.x0, z0: r.z0, x1: cx - pathW / 2, z1: cz - pathW / 2 },
    { x0: cx + pathW / 2, z0: r.z0, x1: r.x1, z1: cz - pathW / 2 },
    { x0: r.x0, z0: cz + pathW / 2, x1: cx - pathW / 2, z1: r.z1 },
    { x0: cx + pathW / 2, z0: cz + pathW / 2, x1: r.x1, z1: r.z1 },
  ];
  // Soft petal colours (not the neon sign palette).
  const flowers = [rgb("#c9607e"), rgb("#e0b84a"), rgb("#ece6d8"), rgb("#8a74c9")];

  for (const q of quads) {
    const inner = shrink(q, 1.2);
    // Low hedge along the lawn edges facing the paths.
    const hedge = shade(PALETTE.foliage[2], 0.9);
    const qcx = (q.x0 + q.x1) / 2;
    const qcz = (q.z0 + q.z1) / 2;
    const nearX = Math.abs(q.x1 - cx) < Math.abs(q.x0 - cx) ? q.x1 - 0.5 : q.x0 + 0.5;
    const nearZ = Math.abs(q.z1 - cz) < Math.abs(q.z0 - cz) ? q.z1 - 0.5 : q.z0 + 0.5;
    addBush(ctx, nearX, SURFACE, qcz, 0.8, 0.9, q.z1 - q.z0 - 1, hedge);
    addBush(ctx, qcx, SURFACE, nearZ, q.x1 - q.x0 - 1, 0.9, 0.8, hedge);

    // Flower bed.
    const fx = rng.range(inner.x0 + 3, inner.x1 - 3);
    const fz = rng.range(inner.z0 + 3, inner.z1 - 3);
    const color = rng.pick(flowers);
    for (let i = 0; i < 10; i++) {
      const f = rng.range(0.22, 0.34);
      addBush(ctx, fx + rng.range(-1.6, 1.6), SURFACE, fz + rng.range(-1.6, 1.6), f, rng.range(0.2, 0.35), f, color);
    }

    // Grass across the lawn.
    for (let i = 0; i < 150; i++) addGrass(ctx, rng.range(q.x0 + 0.6, q.x1 - 0.6), SURFACE, rng.range(q.z0 + 0.6, q.z1 - 0.6), rng);

    // Trees, rejecting spots too close to each other or the flower bed.
    const placed: [number, number][] = [[fx, fz]];
    for (let tries = 0; tries < 40 && placed.length < 6; tries++) {
      const tx = rng.range(inner.x0 + 1, inner.x1 - 1);
      const tz = rng.range(inner.z0 + 1, inner.z1 - 1);
      if (placed.some(([px, pz]) => Math.hypot(px - tx, pz - tz) < 4.5)) continue;
      placed.push([tx, tz]);
      addTree(ctx, tx, SURFACE, tz, rng, rng.range(0.9, 1.3));
    }
  }

  // Benches and lamps along the paths, facing the walkway.
  for (const d of [-1, 1]) {
    for (const t of [9, 14]) {
      addBench(ctx, cx + d * t, SURFACE, cz - pathW / 2 - 0.6, 0);
      addBench(ctx, cx - pathW / 2 - 0.6, SURFACE, cz + d * t, Math.PI / 2);
    }
    addStreetlight(ctx, cx + d * 11.5, SURFACE, cz + pathW / 2 + 0.4, Math.PI, 0.7);
    addStreetlight(ctx, cx + pathW / 2 + 0.4, SURFACE, cz + d * 11.5, -Math.PI / 2, 0.7);
  }
}
