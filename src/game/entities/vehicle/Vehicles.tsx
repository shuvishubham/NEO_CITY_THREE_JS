import { useMemo } from "react";
import { CITY } from "../../world/city/config";
import { parkedCars } from "../../world/city/parking";
import { CAR_COLORS } from "./config";
import { Vehicle } from "./Vehicle";

/** Spawns the city's parked cars. */
export function Vehicles({ spawnAvenue }: { spawnAvenue: number }) {
  const cars = useMemo(() => parkedCars(CITY.seed, spawnAvenue), [spawnAvenue]);
  return (
    <>
      {cars.map((c) => (
        <Vehicle
          key={c.id}
          id={c.id}
          x={c.position[0]}
          z={c.position[1]}
          yaw={c.yaw}
          color={CAR_COLORS[c.colorIndex % CAR_COLORS.length]}
        />
      ))}
    </>
  );
}
