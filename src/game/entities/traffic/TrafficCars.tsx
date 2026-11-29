import { useEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import {
  CuboidCollider,
  RigidBody,
  useBeforePhysicsStep,
  useRapier,
  type RapierCollider,
  type RapierRigidBody,
} from "@react-three/rapier";
import type { Group } from "three";
import { CITY } from "../../world/city/config";
import { useGameWorld } from "../../world/GameWorld";
import { useGameStore } from "../../stores/GameStoreProvider";
import { VEHICLE_GROUPS } from "../../physics/groups";
import { exposeDebug } from "../../debug/registry";
import { RIDE_HEIGHT, VEHICLE } from "../vehicle/config";
import { VehicleModel } from "../vehicle/VehicleModel";
import { TrafficManager, type TrafficAgent } from "./TrafficManager";

/** AI traffic: a fixed pool of cars, recycled rather than mounted/unmounted. */
export function TrafficCars() {
  const world = useGameWorld();
  const physics = useRapier();
  const quality = useGameStore((s) => s.quality);
  // Pool size is fixed for the session (chosen from the initial quality tier).
  const manager = useMemo(() => new TrafficManager(world, quality === "low" ? 6 : 12, CITY.seed), [world]);

  useEffect(() => {
    manager.setPhysics(physics);
    world.traffic = manager;
    const undebug = exposeDebug("traffic", manager);
    return () => {
      undebug();
      if (world.traffic === manager) world.traffic = null;
    };
  }, [world, manager, physics]);

  useBeforePhysicsStep((w) => manager.step(w.timestep));

  return (
    <>
      {manager.agents.map((a) => (
        <TrafficCar key={a.id} agent={a} manager={manager} />
      ))}
    </>
  );
}

function TrafficCar({ agent, manager }: { agent: TrafficAgent; manager: TrafficManager }) {
  const body = useRef<RapierRigidBody>(null);
  const collider = useRef<RapierCollider>(null);
  const model = useRef<Group>(null);

  useEffect(() => {
    if (body.current && collider.current && model.current) manager.attach(agent.id, body.current, collider.current, model.current);
  }, [agent, manager]);

  // Hide pooled cars that are parked off-world.
  useFrame(() => {
    if (model.current) model.current.visible = agent.active;
  });

  return (
    <RigidBody ref={body} type="kinematicPosition" colliders={false} position={[0, -200 - agent.id * 5, 0]}>
      <CuboidCollider ref={collider} args={VEHICLE.half} collisionGroups={VEHICLE_GROUPS} />
      <group ref={model} name="traffic-car" visible={false}>
        <group position={[0, -RIDE_HEIGHT, 0]}>
          <VehicleModel color={agent.color} controller={agent} />
        </group>
      </group>
    </RigidBody>
  );
}
