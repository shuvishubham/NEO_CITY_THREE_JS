import { createContext, useContext } from "react";
import type { Object3D } from "three";
import type { RapierRigidBody } from "@react-three/rapier";
import type { VehicleController } from "./VehicleController";

export interface VehicleHandle {
  id: string;
  controller: VehicleController;
  body: RapierRigidBody;
  /** Interpolated scene object of the body (render-rate position/rotation). */
  object: Object3D;
}

/** Live vehicles in the world, so the player can find, enter and drive them. */
export class VehicleRegistry {
  private readonly vehicles = new Map<string, VehicleHandle>();

  add(handle: VehicleHandle) {
    this.vehicles.set(handle.id, handle);
    return () => {
      if (this.vehicles.get(handle.id) === handle) this.vehicles.delete(handle.id);
    };
  }

  all(): Iterable<VehicleHandle> {
    return this.vehicles.values();
  }

  get(id: string) {
    return this.vehicles.get(id);
  }
}

export const VehicleRegistryContext = createContext<VehicleRegistry | null>(null);

export function useVehicleRegistry(): VehicleRegistry {
  const registry = useContext(VehicleRegistryContext);
  if (!registry) throw new Error("useVehicleRegistry must be used inside <VehicleRegistryContext>");
  return registry;
}
