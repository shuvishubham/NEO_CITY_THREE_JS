import { useEffect } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import { useBeforePhysicsStep } from "@react-three/rapier";
import { exposeDebug } from "../../debug/registry";
import { useGameWorld } from "../GameWorld";

/** Per-step world bookkeeping: the signal clock and the camera snapshot. */
export function WorldSystems() {
  const world = useGameWorld();
  const camera = useThree((s) => s.camera);
  useEffect(() => exposeDebug("world", world), [world]);
  useBeforePhysicsStep((w) => world.signals.update(w.timestep));
  useFrame(() => world.updateView(camera));
  return null;
}
