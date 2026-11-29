import { useEffect, useRef, useState } from "react";
import {
  CuboidCollider,
  RigidBody,
  useBeforePhysicsStep,
  useRapier,
  type RapierCollider,
  type RapierRigidBody,
} from "@react-three/rapier";
import type { Group } from "three";
import { VEHICLE_GROUPS } from "../../physics/groups";
import { RIDE_HEIGHT, VEHICLE } from "./config";
import { useVehicleRegistry } from "./registry";
import { VehicleController } from "./VehicleController";
import { VehicleModel } from "./VehicleModel";

/** Wiring for one car: kinematic body + collider, controller, registry entry, model. */
export function Vehicle({ id, x, z, yaw, color }: { id: string; x: number; z: number; yaw: number; color: string }) {
  const { world, rapier } = useRapier();
  const registry = useVehicleRegistry();
  const body = useRef<RapierRigidBody>(null);
  const collider = useRef<RapierCollider>(null);
  const object = useRef<Group>(null);
  const [controller, setController] = useState<VehicleController | null>(null);

  useEffect(() => {
    if (!body.current || !collider.current || !object.current) return;
    const c = new VehicleController(world, rapier, body.current, collider.current, yaw);
    const unregister = registry.add({ id, controller: c, body: body.current, object: object.current });
    setController(c);
    return () => {
      unregister();
      c.dispose();
      setController(null);
    };
  }, [world, rapier, registry, id, yaw]);

  useBeforePhysicsStep((w) => controller?.step(w.timestep));

  return (
    <RigidBody
      ref={body}
      type="kinematicPosition"
      colliders={false}
      position={[x, RIDE_HEIGHT, z]}
      rotation={[0, yaw, 0]}
    >
      <CuboidCollider ref={collider} args={VEHICLE.half} collisionGroups={VEHICLE_GROUPS} />
      <group ref={object} name="vehicle">
        <group position={[0, -RIDE_HEIGHT, 0]}>
          <VehicleModel color={color} controller={controller} />
        </group>
      </group>
    </RigidBody>
  );
}
