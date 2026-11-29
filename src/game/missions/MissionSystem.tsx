import { useEffect, useMemo } from "react";
import { useBeforePhysicsStep } from "@react-three/rapier";
import { exposeDebug } from "../debug/registry";
import { useGameStoreApi } from "../stores/GameStoreProvider";
import { CITY } from "../world/city/config";
import { generateLayout } from "../world/city/layout";
import { buildSidewalkGraph } from "../world/city/navigation";
import { useGameWorld } from "../world/GameWorld";
import { MissionManager } from "./MissionManager";
import { MissionMarkers } from "./MissionMarkers";

/** Owns the mission manager for this game session and draws its markers. */
export function MissionSystem() {
  const world = useGameWorld();
  const store = useGameStoreApi();
  const manager = useMemo(() => {
    const layout = generateLayout(CITY.seed);
    return new MissionManager(world, store, layout, buildSidewalkGraph(layout), CITY.seed);
  }, [world, store]);

  useEffect(() => {
    world.missions = manager;
    const undebug = exposeDebug("missions", manager);
    return () => {
      undebug();
      if (world.missions === manager) world.missions = null;
      // Leaving the game mid-mission: don't leave a stale HUD behind.
      store.getState().setMission(null);
    };
  }, [world, manager, store]);

  useBeforePhysicsStep((w) => manager.update(w.timestep));

  return <MissionMarkers manager={manager} />;
}
