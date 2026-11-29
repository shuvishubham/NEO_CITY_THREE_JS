import { InstanceBuffer } from "../../core/InstanceBuffer";
import { MeshBuilder } from "../../core/MeshBuilder";

/** A traffic signal head; its lamp colour is animated at runtime. */
export interface SignalLight {
  x: number;
  y: number;
  z: number;
  rotY: number;
  /** Axis of the traffic it controls. */
  axis: "x" | "z";
}

export interface Collider {
  center: [number, number, number];
  half: [number, number, number];
  /** Props block the player but are ignored by the camera. */
  prop?: boolean;
}

/**
 * Everything a generation pass writes into. Each MeshBuilder becomes one
 * merged mesh and each InstanceBuffer one InstancedMesh, so the draw-call
 * count is fixed regardless of city size.
 */
export function createCityContext() {
  return {
    ground: new MeshBuilder(),
    body: new MeshBuilder(),
    glass: new MeshBuilder(),
    lit: new MeshBuilder(),
    water: new MeshBuilder(),
    inst: {
      markings: new InstanceBuffer(),
      trunk: new InstanceBuffer(),
      foliage: new InstanceBuffer(),
      lightBody: new InstanceBuffer(),
      lightLamp: new InstanceBuffer(),
      bench: new InstanceBuffer(),
      hydrant: new InstanceBuffer(),
      trafficBody: new InstanceBuffer(),
      grass: new InstanceBuffer(),
      lightPool: new InstanceBuffer(),
      bin: new InstanceBuffer(),
    },
    signals: [] as SignalLight[],
    colliders: [] as Collider[],
  };
}

export type CityContext = ReturnType<typeof createCityContext>;

export function addCollider(
  ctx: CityContext,
  x0: number,
  y0: number,
  z0: number,
  x1: number,
  y1: number,
  z1: number,
  prop = false,
) {
  ctx.colliders.push({
    center: [(x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2],
    half: [(x1 - x0) / 2, (y1 - y0) / 2, (z1 - z0) / 2],
    prop,
  });
}

/** Axis-aligned collider around a point, for upright props. */
export function addPropCollider(ctx: CityContext, x: number, y: number, z: number, hx: number, h: number, hz: number) {
  addCollider(ctx, x - hx, y, z - hz, x + hx, y + h, z + hz, true);
}
