import { createContext, useContext } from "react";
import { Frustum, Matrix4, Sphere, Vector3, type Camera } from "three";
import { VehicleRegistry, type VehicleHandle } from "../entities/vehicle/registry";
import { TimeOfDay } from "../systems/TimeOfDay";
import { TrafficSignals } from "../systems/TrafficSignals";
import type { NpcManager } from "../entities/npc/NpcManager";
import type { TrafficManager } from "../entities/traffic/TrafficManager";
import type { MissionManager } from "../missions/MissionManager";
import type { PlayerAnimator } from "../entities/player/PlayerAnimator";
import type { PlayerController } from "../entities/player/PlayerController";

const m = new Matrix4();
const sphere = new Sphere();
const dir = new Vector3();

/**
 * Shared, mutable world state for gameplay systems (not React state). Each
 * system reads what others publish: traffic needs pedestrians and the
 * player, pedestrians need cars and signals, spawners need the camera.
 */
export class GameWorld {
  readonly vehicles = new VehicleRegistry();
  readonly signals = new TrafficSignals();
  /** In-game clock and the lighting it implies (read by renderers and audio). */
  readonly time = new TimeOfDay();
  npcs: NpcManager | null = null;
  traffic: TrafficManager | null = null;
  missions: MissionManager | null = null;

  /** Published by the player every physics step. */
  readonly player = {
    /** Capsule centre, or the car's centre while driving. */
    position: new Vector3(),
    driving: null as VehicleHandle | null,
    /** Talking to an NPC (by id), if any. */
    talkingTo: null as number | null,
    /** On-foot simulation and animation (for audio and effects). */
    avatar: null as { controller: PlayerController; animator: PlayerAnimator } | null,
  };

  /** Camera snapshot for "is this out of sight?" spawn checks. */
  readonly view = { position: new Vector3(), frustum: new Frustum(), yaw: 0 };

  updateView(camera: Camera) {
    this.view.position.copy(camera.position);
    camera.getWorldDirection(dir);
    this.view.yaw = Math.atan2(dir.x, dir.z);
    m.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    this.view.frustum.setFromProjectionMatrix(m);
  }

  /** Visible to the player: inside the view frustum, with a margin. */
  isInView(p: { x: number; y: number; z: number }, radius = 3) {
    sphere.center.set(p.x, p.y, p.z);
    sphere.radius = radius;
    return this.view.frustum.intersectsSphere(sphere);
  }

  distanceToPlayer(x: number, z: number) {
    return Math.hypot(x - this.player.position.x, z - this.player.position.z);
  }
}

export const GameWorldContext = createContext<GameWorld | null>(null);

export function useGameWorld(): GameWorld {
  const w = useContext(GameWorldContext);
  if (!w) throw new Error("useGameWorld must be used inside <GameWorldContext>");
  return w;
}
