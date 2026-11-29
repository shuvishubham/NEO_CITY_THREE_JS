import { Suspense, useMemo } from "react";
import { Physics } from "@react-three/rapier";
import { PHYSICS } from "../config";
import { Player } from "../entities/player/Player";
import { NpcCrowd } from "../entities/npc/NpcCrowd";
import { MissionSystem } from "../missions/MissionSystem";
import { TrafficCars } from "../entities/traffic/TrafficCars";
import { VehicleRegistryContext } from "../entities/vehicle/registry";
import { Vehicles } from "../entities/vehicle/Vehicles";
import { useGameStore } from "../stores/GameStoreProvider";
import { City } from "../world/components/City";
import { WorldSystems } from "../world/components/WorldSystems";
import { GameWorld, GameWorldContext } from "../world/GameWorld";
import { SPAWN, SPAWN_AVENUE } from "../world/city/config";
import { AudioSystem } from "../audio/AudioSystem";
import { Ambience } from "./Ambience";
import { Atmosphere } from "./Atmosphere";
import { Effects } from "./Effects";
import { SceneReady } from "./SceneReady";

/** Physics updates before default-priority frame callbacks (camera, animation). */
const PHYSICS_PRIORITY = -10;

export function Scene() {
  const paused = useGameStore((s) => s.paused);
  // Shared gameplay state for this game session (vehicles, signals, crowd, traffic).
  const world = useMemo(() => new GameWorld(), []);

  return (
    <GameWorldContext.Provider value={world}>
      <Atmosphere />
      <Ambience />
      <AudioSystem />

      {/* Physics suspends while the Rapier WASM module loads. */}
      <Suspense fallback={null}>
        <Physics
          gravity={PHYSICS.gravity}
          timeStep={PHYSICS.timeStep}
          paused={paused}
          updatePriority={PHYSICS_PRIORITY}
        >
          <VehicleRegistryContext.Provider value={world.vehicles}>
              <WorldSystems />
              <City />
              <Vehicles spawnAvenue={SPAWN_AVENUE} />
              <TrafficCars />
              <NpcCrowd />
              <Player spawn={SPAWN.position} yaw={SPAWN.yaw} />
              <MissionSystem />
          </VehicleRegistryContext.Provider>
        </Physics>
        <SceneReady />
      </Suspense>

      <Effects />
    </GameWorldContext.Provider>
  );
}
