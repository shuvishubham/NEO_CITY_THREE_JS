import { Vector3, type Camera } from "three";
import type { RapierCollider, useRapier } from "@react-three/rapier";
import { clamp, damp, dampAngle } from "../../core/math";
import { SOLID_QUERY } from "../../physics/groups";
import { CAMERA } from "./config";

type RapierContext = ReturnType<typeof useRapier>;
const IDENTITY = { x: 0, y: 0, z: 0, w: 1 };

/**
 * Orbiting third-person camera. Yaw/pitch come straight from the mouse (no
 * input lag); the focus point is smoothed so steps and landings don't jolt
 * the view. A sphere cast from the focus towards the camera pulls it in front
 * of buildings and the ground, so it never clips through solid geometry.
 */
export class ThirdPersonCamera {
  yaw: number;
  pitch: number = CAMERA.pitch;
  /** Preferred distance (mouse wheel). */
  distance: number = CAMERA.distance;
  /** Actual distance after collision this frame. */
  current: number = CAMERA.distance;

  /** Look-at height above the anchor (feet on foot, ground under a car). */
  focusHeight: number = CAMERA.focusHeight;
  /** Seconds since the mouse last moved the camera. */
  idle = 0;

  /** Eased versions of distance/focusHeight, so mode switches glide. */
  private smoothDistance: number = CAMERA.distance;
  private smoothFocusHeight: number = CAMERA.focusHeight;

  readonly focus = new Vector3();
  private readonly dir = new Vector3();
  private readonly ball;
  private readonly focusProbe;
  private initialized = false;

  constructor(
    private readonly world: RapierContext["world"],
    rapier: RapierContext["rapier"],
    /** Collider the camera ignores (the player, or the car being driven). */
    public exclude: RapierCollider,
    yaw: number,
  ) {
    this.yaw = yaw;
    this.ball = new rapier.Ball(CAMERA.radius);
    this.focusProbe = new rapier.Ball(0.1);
  }

  look(dx: number, dy: number) {
    if (dx || dy) this.idle = 0;
    this.yaw -= dx * CAMERA.sensitivity;
    this.pitch = clamp(this.pitch + dy * CAMERA.sensitivity, CAMERA.minPitch, CAMERA.maxPitch);
  }

  zoom(wheelDelta: number) {
    this.distance = clamp(this.distance + wheelDelta * CAMERA.wheelSensitivity, CAMERA.minZoom, CAMERA.maxZoom);
  }

  /**
   * Swing back behind a heading once the mouse has been left alone, e.g. a
   * chase camera that recentres behind the car.
   */
  follow(targetYaw: number, rate: number, dt: number, delay = 1.2) {
    if (this.idle > delay) this.yaw = dampAngle(this.yaw, targetYaw, rate, dt);
  }

  /** `anchor` is the (interpolated) feet position, or the ground under the car. */
  update(dt: number, anchor: Vector3, camera: Camera) {
    this.idle += dt;
    this.smoothDistance = damp(this.smoothDistance, this.distance, 3, dt);
    this.smoothFocusHeight = damp(this.smoothFocusHeight, this.focusHeight, 4, dt);
    const fx = anchor.x;
    const fy = anchor.y + this.smoothFocusHeight;
    const fz = anchor.z;
    // Snap rather than smooth over big jumps (teleport, respawn): easing the
    // focus across the gap would drag the camera through buildings.
    const jumped = (this.focus.x - fx) ** 2 + (this.focus.y - fy) ** 2 + (this.focus.z - fz) ** 2 > 16;
    if (!this.initialized || jumped) {
      this.focus.set(fx, fy, fz);
      this.initialized = true;
    } else {
      this.focus.x = damp(this.focus.x, fx, CAMERA.followRateXZ, dt);
      this.focus.z = damp(this.focus.z, fz, CAMERA.followRateXZ, dt);
      this.focus.y = damp(this.focus.y, fy, CAMERA.followRateY, dt);
      // The smoothed focus lags on a chord behind the player and can cut a
      // building corner at sprint speed; never cast from inside a wall.
      if (this.world.intersectionWithShape(this.focus, IDENTITY, this.focusProbe, undefined, SOLID_QUERY, this.exclude)) {
        this.focus.set(fx, fy, fz);
      }
    }

    const cp = Math.cos(this.pitch);
    this.dir.set(Math.sin(this.yaw) * cp, Math.sin(this.pitch), Math.cos(this.yaw) * cp);

    const hit = this.world.castShape(
      this.focus,
      IDENTITY,
      this.dir,
      this.ball,
      0,
      this.smoothDistance,
      true,
      undefined,
      SOLID_QUERY,
      this.exclude,
    );
    // No minimum here: in a narrow alley the camera comes right up to the
    // player (the model hides itself) rather than sitting inside a wall.
    const allowed = hit ? Math.max(0, hit.time_of_impact - 0.05) : this.smoothDistance;
    // Snap in immediately (never show the inside of a wall), ease back out.
    this.current = allowed < this.current ? allowed : damp(this.current, allowed, CAMERA.zoomOutRate, dt);

    camera.position.copy(this.focus).addScaledVector(this.dir, this.current);
    camera.lookAt(this.focus);
  }
}
