import { RIDE_HEIGHT, VEHICLE } from "./config";
import type { VehicleHandle, VehicleRegistry } from "./registry";

type Point = { x: number; y: number; z: number };

/** Horizontal distance from a point to the edge of a car body at (x, z, yaw); 0 = touching. */
export function distanceToCarBody(x: number, z: number, yaw: number, p: { x: number; z: number }) {
  const dx = p.x - x;
  const dz = p.z - z;
  // Into the car's local frame (local +z = heading).
  const c = Math.cos(yaw);
  const s = Math.sin(yaw);
  const lx = dx * c - dz * s;
  const lz = dx * s + dz * c;
  const ox = Math.max(0, Math.abs(lx) - VEHICLE.half[0]);
  const oz = Math.max(0, Math.abs(lz) - VEHICLE.half[2]);
  return Math.hypot(ox, oz);
}

/** Horizontal distance from a point to the edge of a car's body (0 = touching). */
export function distanceToVehicle(v: VehicleHandle, p: Point) {
  const t = v.body.translation();
  return distanceToCarBody(t.x, t.z, v.controller.yaw, p);
}

/** Closest car the player can get into right now, if any. */
export function findEnterableVehicle(registry: VehicleRegistry, p: Point): VehicleHandle | null {
  let best: VehicleHandle | null = null;
  let bestD: number = VEHICLE.enterReach;
  for (const v of registry.all()) {
    if (v.controller.driven || Math.abs(v.controller.speed) > 2) continue;
    if (Math.abs(p.y - v.body.translation().y) > 2.5) continue;
    const d = distanceToVehicle(v, p);
    if (d <= bestD) {
      best = v;
      bestD = d;
    }
  }
  return best;
}

/**
 * Where the driver can step out: driver's door first, then passenger side,
 * behind, in front, and finally the roof. `isFree` checks a candidate body
 * position (capsule centre) for room and ground.
 */
export function findExitSpot(v: VehicleHandle, bodyHeight: number, isFree: (p: Point) => boolean): Point | null {
  const t = v.body.translation();
  const ground = t.y - RIDE_HEIGHT;
  const c = Math.cos(v.controller.yaw);
  const s = Math.sin(v.controller.yaw);
  const side = VEHICLE.half[0] + 0.75;
  const end = VEHICLE.half[2] + 0.8;
  const candidates: [number, number, number][] = [
    [side, 0.3, 0], // driver's door (left: drive on the right)
    [-side, 0.3, 0],
    [side, -1.4, 0],
    [-side, -1.4, 0],
    [0, -end, 0],
    [0, end, 0],
    [0, 0, 1.55], // roof
  ];
  for (const [lx, lz, up] of candidates) {
    const p = { x: t.x + lx * c + lz * s, y: ground + bodyHeight + up + 0.05, z: t.z - lx * s + lz * c };
    if (isFree(p)) return p;
  }
  return null;
}
