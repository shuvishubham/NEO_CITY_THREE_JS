import type { BufferGeometry } from "three";
import type { InstanceData } from "../../core/InstanceBuffer";
import { Rng } from "../../core/rng";
import { CITY } from "./config";
import { createCityContext, type Collider, type SignalLight } from "./context";
import { buildDistrict } from "./districts";
import { generateLayout, type CityLayout } from "./layout";
import {
  benchGeometry,
  binGeometry,
  decalGeometry,
  grassGeometry,
  centeredBoxGeometry,
  hydrantGeometry,
  streetlightGeometry,
  trafficLightGeometry,
  unitBoxGeometry,
} from "./props";
import { buildBlockGround, buildOutskirts, buildRoads, buildSidewalkProps } from "./streets";

export type CityMaterial = "opaque" | "glass" | "lit" | "water" | "lamp" | "foliage" | "grass" | "pool";

export interface CityMesh {
  key: string;
  geometry: BufferGeometry;
  material: CityMaterial;
  castShadow: boolean;
  receiveShadow: boolean;
}

export interface CityInstances extends CityMesh {
  data: InstanceData;
}

export interface CityData {
  layout: CityLayout;
  meshes: CityMesh[];
  instances: CityInstances[];
  colliders: Collider[];
  signals: SignalLight[];
  stats: { vertices: number; instances: number; drawCalls: number; colliders: number };
  dispose: () => void;
}

/**
 * Deterministic city generation: layout → geometry. Pure CPU work with no
 * React or renderer dependency, so it can move into a Web Worker later.
 */
export function generateCity(seed: number = CITY.seed): CityData {
  const layout = generateLayout(seed);
  const ctx = createCityContext();
  const rng = new Rng(seed);

  buildRoads(ctx, rng.fork(1));
  buildOutskirts(ctx, rng.fork(2));
  layout.blocks.forEach((block, i) => {
    // Each block gets its own stream so editing one district can't reshuffle others.
    const blockRng = rng.fork(100 + i);
    buildBlockGround(ctx, block);
    buildDistrict(ctx, block, blockRng);
    buildSidewalkProps(ctx, block, blockRng.fork(7));
  });

  const meshes: CityMesh[] = [
    { key: "ground", geometry: ctx.ground.build(), material: "opaque", castShadow: false, receiveShadow: true },
    { key: "buildings", geometry: ctx.body.build(), material: "opaque", castShadow: true, receiveShadow: true },
    { key: "glass", geometry: ctx.glass.build(), material: "glass", castShadow: false, receiveShadow: true },
    { key: "lit", geometry: ctx.lit.build(), material: "lit", castShadow: false, receiveShadow: false },
    { key: "water", geometry: ctx.water.build(), material: "water", castShadow: false, receiveShadow: true },
  ];

  const unitBox = unitBoxGeometry();
  const cube = centeredBoxGeometry();
  const light = streetlightGeometry();
  const i = ctx.inst;
  const instances: CityInstances[] = [
    { key: "markings", geometry: unitBox, data: i.markings.toData(), material: "opaque", castShadow: false, receiveShadow: true },
    { key: "trunks", geometry: unitBox, data: i.trunk.toData(), material: "opaque", castShadow: true, receiveShadow: true },
    { key: "foliage", geometry: cube, data: i.foliage.toData(), material: "foliage", castShadow: true, receiveShadow: true },
    { key: "grass", geometry: grassGeometry(), data: i.grass.toData(), material: "grass", castShadow: false, receiveShadow: true },
    { key: "lightPool", geometry: decalGeometry(), data: i.lightPool.toData(), material: "pool", castShadow: false, receiveShadow: false },
    { key: "bin", geometry: binGeometry(), data: i.bin.toData(), material: "opaque", castShadow: true, receiveShadow: true },
    { key: "lightBody", geometry: light.body, data: i.lightBody.toData(), material: "opaque", castShadow: true, receiveShadow: false },
    { key: "lightLamp", geometry: light.lamp, data: i.lightLamp.toData(), material: "lamp", castShadow: false, receiveShadow: false },
    { key: "bench", geometry: benchGeometry(), data: i.bench.toData(), material: "opaque", castShadow: true, receiveShadow: true },
    { key: "hydrant", geometry: hydrantGeometry(), data: i.hydrant.toData(), material: "opaque", castShadow: true, receiveShadow: true },
    { key: "trafficBody", geometry: trafficLightGeometry(), data: i.trafficBody.toData(), material: "opaque", castShadow: true, receiveShadow: false },
  ].filter((set) => set.data.count > 0) as CityInstances[];

  const geometries = new Set<BufferGeometry>([...meshes, ...instances].map((m) => m.geometry));

  return {
    layout,
    meshes,
    instances,
    colliders: ctx.colliders,
    signals: ctx.signals,
    stats: {
      vertices: meshes.reduce((n, m) => n + m.geometry.getAttribute("position").count, 0),
      instances: instances.reduce((n, s) => n + s.data.count, 0),
      drawCalls: meshes.length + instances.length,
      colliders: ctx.colliders.length,
    },
    dispose: () => geometries.forEach((g) => g.dispose()),
  };
}
