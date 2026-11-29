import { Rng } from "../../core/rng";
import { CITY, blockStart, roadCenter } from "./config";

export interface ParkedCar {
  id: string;
  position: [number, number];
  yaw: number;
  colorIndex: number;
}

/** Kerbside parking lane, outside the driving lane (navigation.DRIVE_LANE). */
const LANE = 3.6;

/**
 * Cars parked in the kerbside lane, facing the direction of traffic (drive on
 * the right). The first one is placed just ahead of the player spawn so a car
 * is always in view; the spawn avenue is otherwise kept clear.
 */
export function parkedCars(seed: number, spawnAvenue: number, count = 10): ParkedCar[] {
  const rng = new Rng(seed ^ 0x5eed);
  const cars: ParkedCar[] = [
    {
      id: "car-0",
      position: [roadCenter(spawnAvenue) + LANE, blockStart(spawnAvenue) + CITY.block / 2 - 8],
      yaw: Math.PI,
      colorIndex: 0,
    },
  ];

  const used = new Set<string>();
  for (let tries = 0; cars.length < count && tries < 200; tries++) {
    const k = rng.int(0, CITY.grid);
    const j = rng.int(0, CITY.grid - 1);
    const alongZ = rng.chance(0.5);
    if (alongZ && k === spawnAvenue) continue;
    const side = rng.chance(0.5) ? 1 : -1;
    const key = `${k}:${j}:${alongZ}:${side}`;
    if (used.has(key)) continue;
    used.add(key);

    // Keep clear of the crossings at both ends of the block.
    const along = blockStart(j) + rng.range(10, CITY.block - 10);
    const across = roadCenter(k) + side * LANE;
    cars.push({
      id: `car-${cars.length}`,
      position: alongZ ? [across, along] : [along, across],
      // Facing traffic direction for that side of the road.
      yaw: alongZ ? (side > 0 ? Math.PI : 0) : side > 0 ? Math.PI / 2 : -Math.PI / 2,
      colorIndex: cars.length,
    });
  }
  return cars;
}
