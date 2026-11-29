import { Vector3 } from "three";
import type { RapierCollider, RapierRigidBody, useRapier } from "@react-three/rapier";
import { dampAngle } from "../../core/math";
import { FEET_OFFSET, PLAYER } from "./config";

type RapierContext = ReturnType<typeof useRapier>;

export interface MoveInput {
  /** Camera-relative strafe (-1..1). */
  x: number;
  /** Camera-relative forward (-1..1). */
  z: number;
  sprint: boolean;
  jump: boolean;
}

export type Locomotion = "idle" | "walk" | "run" | "jump" | "fall";

const UP = { x: 0, y: 1, z: 0 };
const IDENTITY = { x: 0, y: 0, z: 0, w: 1 };
const JUMP_SPEED = Math.sqrt(2 * PLAYER.gravity * PLAYER.jumpHeight);

/**
 * Movement simulation for the player. Pure logic: owns no meshes and knows
 * nothing about React. Runs once per fixed physics step, before Rapier steps,
 * and moves a kinematic body through Rapier's character controller (which
 * resolves walls, slopes, steps and ground snapping).
 */
export class PlayerController {
  /** Intended velocity (m/s); y is the vertical speed. */
  readonly velocity = new Vector3();
  /** What actually happened after collisions (m/s); drives animation. */
  readonly realized = new Vector3();
  grounded = false;
  /** Yaw the character faces (radians, 0 = +z). */
  facing: number;
  locomotion: Locomotion = "idle";
  /** Times the safety net had to rescue the player (respawn/unstick). */
  rescues = 0;
  /** Why and where the last rescue happened, for diagnostics. */
  lastRescue: { reason: "fell" | "stuck"; x: number; y: number; z: number } | null = null;

  private readonly kcc;
  private readonly probe;
  private readonly lastSafe = new Vector3();
  private readonly next = new Vector3();
  private coyote = 0;
  private jumpBuffer = 0;
  private airTime = 0;
  private stuckSteps = 0;

  constructor(
    private readonly world: RapierContext["world"],
    private readonly rapier: RapierContext["rapier"],
    private readonly body: RapierRigidBody,
    private readonly collider: RapierCollider,
    spawn: Vector3,
    facing: number,
  ) {
    this.facing = facing;
    this.lastSafe.copy(spawn);

    const kcc = world.createCharacterController(0.02);
    kcc.setUp(UP);
    kcc.setMaxSlopeClimbAngle(PLAYER.maxSlope);
    kcc.setMinSlopeSlideAngle(PLAYER.maxSlope);
    kcc.enableAutostep(PLAYER.stepHeight, 0.2, false);
    kcc.enableSnapToGround(PLAYER.snapToGround);
    kcc.setSlideEnabled(true);
    kcc.setApplyImpulsesToDynamicBodies(true);
    this.kcc = kcc;

    // A box inscribed in the capsule, inset ~10 cm: resting contact and the
    // controller's skin tolerances never count as "stuck", only genuine
    // overlap does. (Not a capsule: Rapier's capsule-vs-box intersection test
    // intermittently misses a capsule fully inside a large box.)
    this.probe = new rapier.Cuboid(PLAYER.radius - 0.13, FEET_OFFSET - 0.12, PLAYER.radius - 0.13);
  }

  step(dt: number, input: MoveInput, cameraYaw: number) {
    const v = this.velocity;
    this.jumpBuffer = input.jump ? PLAYER.jumpBuffer : Math.max(0, this.jumpBuffer - dt);
    this.coyote = this.grounded ? PLAYER.coyoteTime : Math.max(0, this.coyote - dt);

    // Camera-relative wish direction. Camera forward is (-sin yaw, 0, -cos yaw).
    const s = Math.sin(cameraYaw);
    const c = Math.cos(cameraYaw);
    let wx = -s * input.z + c * input.x;
    let wz = -c * input.z - s * input.x;
    const wishLen = Math.hypot(wx, wz);
    if (wishLen > 1) {
      wx /= wishLen;
      wz /= wishLen;
    }
    const speed = input.sprint ? PLAYER.runSpeed : PLAYER.walkSpeed;
    const accel = !this.grounded ? PLAYER.airAccel : wishLen > 0.01 ? PLAYER.groundAccel : PLAYER.groundDecel;
    approach(v, wx * speed, wz * speed, accel * dt);

    // Vertical: jump (buffered + coyote time), gravity, or stick to ground.
    if (this.jumpBuffer > 0 && this.coyote > 0) {
      v.y = JUMP_SPEED;
      this.jumpBuffer = 0;
      this.coyote = 0;
      this.grounded = false;
    } else if (this.grounded && v.y <= 0) {
      v.y = -2; // keeps contact; snap-to-ground handles the rest
    } else {
      v.y = Math.max(v.y - PLAYER.gravity * dt, -PLAYER.terminalVelocity);
    }

    const desired = { x: v.x * dt, y: v.y * dt, z: v.z * dt };
    this.kcc.computeColliderMovement(this.collider, desired, this.rapier.QueryFilterFlags.EXCLUDE_SENSORS);
    const move = this.kcc.computedMovement();
    this.grounded = this.kcc.computedGrounded();
    if (v.y > 0 && move.y < desired.y * 0.5) v.y = 0; // head hit a ceiling
    if (this.grounded && v.y < 0) v.y = -2;

    const pos = this.body.translation();
    this.next.set(pos.x + move.x, pos.y + move.y, pos.z + move.z);
    this.realized.set(move.x / dt, move.y / dt, move.z / dt);

    if (!this.safetyNet(pos)) return;
    this.body.setNextKinematicTranslation(this.next);

    // Face the intended direction (not the realized one, so sliding along a
    // wall doesn't twist the character).
    if (Math.hypot(v.x, v.z) > 0.3) {
      this.facing = dampAngle(this.facing, Math.atan2(v.x, v.z), PLAYER.turnRate, dt);
    }
    this.updateLocomotion(dt);
  }

  /** Instantly place the player (spawn, respawn, debug). */
  teleport(p: { x: number; y: number; z: number }) {
    this.body.setTranslation(p, true);
    this.body.setNextKinematicTranslation(p);
    this.velocity.set(0, 0, 0);
    this.realized.set(0, 0, 0);
    this.stuckSteps = 0;
    this.grounded = false;
  }

  /** True when the capsule genuinely overlaps world geometry. */
  isOverlapping(p: { x: number; y: number; z: number }) {
    return (
      this.world.intersectionWithShape(
        p,
        IDENTITY,
        this.probe,
        this.rapier.QueryFilterFlags.EXCLUDE_SENSORS,
        undefined,
        this.collider,
      ) !== null
    );
  }

  dispose() {
    this.world.removeCharacterController(this.kcc);
  }

  /**
   * Guarantees the two failure modes never stick: falling out of the world
   * respawns at the last safe ground position, and overlapping geometry for
   * more than a few steps (spawned/teleported inside something) does too.
   * Returns false when it moved the player itself.
   */
  private safetyNet(pos: { x: number; y: number; z: number }) {
    if (pos.y < PLAYER.killY) {
      this.rescue("fell", pos);
      return false;
    }
    const overlapping = this.isOverlapping(pos);
    this.stuckSteps = overlapping ? this.stuckSteps + 1 : 0;
    if (this.stuckSteps > PLAYER.maxStuckSteps) {
      this.rescue("stuck", pos);
      return false;
    }
    if (this.grounded && !overlapping) this.lastSafe.set(pos.x, pos.y, pos.z);
    return true;
  }

  private rescue(reason: "fell" | "stuck", at: { x: number; y: number; z: number }) {
    this.rescues++;
    this.lastRescue = { reason, x: at.x, y: at.y, z: at.z };
    this.teleport({ x: this.lastSafe.x, y: this.lastSafe.y + 0.05, z: this.lastSafe.z });
  }

  private updateLocomotion(dt: number) {
    this.airTime = this.grounded ? 0 : this.airTime + dt;
    if (!this.grounded) {
      // Short airborne blips (stepping off a kerb) don't flip to "fall".
      if (this.velocity.y > 0) this.locomotion = "jump";
      else if (this.airTime > 0.12 || this.locomotion === "jump") this.locomotion = "fall";
      return;
    }
    const hs = Math.hypot(this.realized.x, this.realized.z);
    this.locomotion =
      hs < 0.3 ? "idle" : hs < (PLAYER.walkSpeed + PLAYER.runSpeed) / 2 ? "walk" : "run";
  }
}

/** Move (v.x, v.z) towards (tx, tz) by at most maxDelta. */
function approach(v: Vector3, tx: number, tz: number, maxDelta: number) {
  const dx = tx - v.x;
  const dz = tz - v.z;
  const d = Math.hypot(dx, dz);
  if (d <= maxDelta || d === 0) {
    v.x = tx;
    v.z = tz;
  } else {
    v.x += (dx / d) * maxDelta;
    v.z += (dz / d) * maxDelta;
  }
}

