import { Quaternion, Vector3 } from "three";
import type { RapierCollider, RapierRigidBody, useRapier } from "@react-three/rapier";
import { clamp01, damp, lerp } from "../../core/math";
import { SOLID_QUERY } from "../../physics/groups";
import { RIDE_HEIGHT, VEHICLE } from "./config";

type RapierContext = ReturnType<typeof useRapier>;

export interface DriveInput {
  /** -1 (S) .. 1 (W). */
  throttle: number;
  /** -1 (A, left) .. 1 (D, right). */
  steer: number;
  /** Space: hard brake / slide. */
  brake: boolean;
}

const UP = { x: 0, y: 1, z: 0 };
const AXIS_Y = new Vector3(0, 1, 0);

/**
 * Arcade car simulation. Pure logic, stepped at the fixed physics rate.
 *
 * The car is a kinematic box moved horizontally through Rapier's character
 * controller, so it slides along walls, can't flip and can't tunnel. Height
 * comes from raycasts at the axles (simple suspension), so the box never
 * touches the road. On top sits a simple model: forward speed with
 * throttle/brake/drag curves,
 * bicycle-model yaw from steering, and sideways velocity scrubbed by tyre
 * grip (lower grip while braking with Space = controllable slides).
 */
export class VehicleController {
  input: DriveInput = { throttle: 0, steer: 0, brake: false };
  /** Someone is at the wheel; otherwise the parking brake holds it. */
  driven = false;
  /** Driver pressed E: brake to a stop, then the player gets out. */
  exitRequested = false;

  yaw: number;
  readonly velocity = new Vector3();
  steerAngle = 0;
  grounded = true;
  /** Front-minus-rear ground height, for a visual pitch. */
  slope = 0;
  /** Accumulated wheel rotation (radians), for rendering. */
  wheelSpin = 0;
  /** Lights state for rendering. */
  braking = false;
  reversing = false;
  /** Speed lost in the last collision (m/s), decays; for effects/tests. */
  impact = 0;

  private readonly kcc;
  private readonly probe;
  private readonly ray;
  private vy = 0;
  private readonly rot = new Quaternion();
  private readonly lastSafe = new Vector3();
  private readonly next = new Vector3();
  private resting = true;

  constructor(
    private readonly world: RapierContext["world"],
    private readonly rapier: RapierContext["rapier"],
    private readonly body: RapierRigidBody,
    readonly collider: RapierCollider,
    yaw: number,
  ) {
    this.yaw = yaw;
    const t = body.translation();
    this.lastSafe.set(t.x, t.y, t.z);

    // Horizontal collision only; height is handled by the axle raycasts.
    const kcc = world.createCharacterController(0.03);
    kcc.setUp(UP);
    kcc.setSlideEnabled(true);
    this.kcc = kcc;
    this.ray = new rapier.Ray({ x: 0, y: 0, z: 0 }, { x: 0, y: -1, z: 0 });

    // Inset box used to check that turning won't swing a corner into a wall.
    const [hx, hy, hz] = VEHICLE.half;
    this.probe = new rapier.Cuboid(hx - 0.06, hy - 0.12, hz - 0.06);
  }

  /** Signed speed along the car's heading. */
  get speed() {
    return this.velocity.x * Math.sin(this.yaw) + this.velocity.z * Math.cos(this.yaw);
  }

  step(dt: number) {
    const parked = !this.driven || this.exitRequested;
    // Parked and still: nothing to simulate (parked cars cost nothing).
    if (parked && this.resting) return;

    const input = parked ? { throttle: 0, steer: 0, brake: true } : this.input;
    const fx = Math.sin(this.yaw);
    const fz = Math.cos(this.yaw);
    // Right-hand side of the car (heading +z → right is -x).
    const rx = -fz;
    const rz = fx;
    let vf = this.velocity.x * fx + this.velocity.z * fz;
    let vl = this.velocity.x * rx + this.velocity.z * rz;

    // Steering: less lock at speed, smooth in and out.
    const speedFrac = clamp01(Math.abs(vf) / VEHICLE.maxSpeed);
    const lock = lerp(VEHICLE.maxSteerLow, VEHICLE.maxSteerHigh, speedFrac);
    this.steerAngle = damp(this.steerAngle, input.steer * lock, input.steer ? VEHICLE.steerRate : VEHICLE.steerReturn, dt);

    // Longitudinal.
    const t = input.throttle;
    this.braking = false;
    if (input.brake) {
      vf = toward(vf, 0, VEHICLE.handbrakeDecel * dt);
      this.braking = true;
    } else if (t > 0 && vf < -0.5) {
      vf = toward(vf, 0, VEHICLE.brakeDecel * dt);
      this.braking = true;
    } else if (t < 0 && vf > 0.5) {
      vf = toward(vf, 0, VEHICLE.brakeDecel * dt);
      this.braking = true;
    } else if (t > 0) {
      const headroom = 1 - (vf / VEHICLE.maxSpeed) ** 2;
      vf = Math.min(VEHICLE.maxSpeed, vf + VEHICLE.accel * t * Math.max(0.15, headroom) * dt);
    } else if (t < 0) {
      vf = Math.max(-VEHICLE.maxReverse, vf - VEHICLE.reverseAccel * -t * dt);
    } else {
      vf = toward(vf, 0, (VEHICLE.coastDecel + VEHICLE.drag * vf * vf) * dt);
    }
    this.reversing = vf < -0.3 && t < 0;

    // Tyres scrub sideways velocity; braking with Space lets the tail slide.
    vl = damp(vl, 0, input.brake ? VEHICLE.slideGrip : VEHICLE.grip, dt);

    // Bicycle-model yaw, capped by available lateral grip.
    let yawRate = -(vf / VEHICLE.wheelBase) * Math.tan(this.steerAngle);
    const cap = VEHICLE.maxLateralAccel / Math.max(Math.abs(vf), 1);
    yawRate = Math.max(-cap, Math.min(cap, yawRate));
    const oldYaw = this.yaw;
    const newYaw = oldYaw + yawRate * dt;

    // Velocity follows the new heading (grip) — or mostly keeps its old
    // direction while sliding.
    const follow = input.brake ? 0.25 : 1;
    const nfx = Math.sin(newYaw);
    const nfz = Math.cos(newYaw);
    const hx = lerp(fx * vf + rx * vl, nfx * vf + -nfz * vl, follow);
    const hz = lerp(fz * vf + rz * vl, nfz * vf + nfx * vl, follow);

    const desired = { x: hx * dt, y: 0, z: hz * dt };
    this.kcc.computeColliderMovement(this.collider, desired, this.rapier.QueryFilterFlags.EXCLUDE_SENSORS);
    const move = this.kcc.computedMovement();

    // Collision response: keep only the motion that actually happened, so a
    // head-on hit stops the car and a glancing one scrapes along the wall.
    // The controller loses a fraction of a percent to numerics on open road;
    // only a real loss counts as a hit (otherwise every step would add drag).
    const lost = Math.hypot(desired.x - move.x, desired.z - move.z);
    const blocked = lost > Math.max(0.002, 0.03 * Math.hypot(desired.x, desired.z));
    if (blocked) {
      const rvx = (move.x / dt) * VEHICLE.wallFriction;
      const rvz = (move.z / dt) * VEHICLE.wallFriction;
      this.impact = Math.max(this.impact, Math.hypot(hx - rvx, hz - rvz));
      this.velocity.set(rvx, 0, rvz);
    } else {
      this.velocity.set(hx, 0, hz);
    }
    this.impact = damp(this.impact, 0, 3, dt);

    const pos = this.body.translation();
    this.next.set(pos.x + move.x, pos.y, pos.z + move.z);
    this.followGround(dt);
    if (this.next.y < VEHICLE.killY) {
      this.reset();
      return;
    }

    // Only turn if the rotated body fits; otherwise a corner would swing
    // into the wall the car is touching.
    this.rot.setFromAxisAngle(AXIS_Y, newYaw);
    if (newYaw !== oldYaw && this.overlaps(this.next, this.rot)) {
      this.rot.setFromAxisAngle(AXIS_Y, oldYaw);
    } else {
      this.yaw = newYaw;
    }

    // Final guarantee: never commit a pose that intersects anything. (The
    // controller's skin tolerance plus the separate height update can very
    // rarely add up to a few centimetres.) Stay put and stop, like a crash.
    if (this.overlaps(this.next, this.rot)) {
      this.rot.setFromAxisAngle(AXIS_Y, oldYaw);
      if (!this.overlaps(pos, this.rot)) {
        this.yaw = oldYaw;
        this.next.set(pos.x, pos.y, pos.z);
        this.impact = Math.max(this.impact, Math.hypot(this.velocity.x, this.velocity.z));
        this.velocity.set(0, 0, 0);
      } else {
        this.rot.setFromAxisAngle(AXIS_Y, this.yaw);
      }
    }

    this.body.setNextKinematicTranslation(this.next);
    this.body.setNextKinematicRotation(this.rot);
    this.wheelSpin += (this.speed * dt) / VEHICLE.wheelRadius;
    if (this.grounded && !this.overlaps(this.next, this.rot)) this.lastSafe.copy(this.next);
    this.resting = this.grounded && Math.hypot(this.velocity.x, this.velocity.z) < 0.05 && Math.abs(this.steerAngle) < 0.01;
  }

  /**
   * Simple suspension: raycast down at both axles, ride at the higher of the
   * two (so the body lifts onto a kerb as soon as a wheel reaches it), ease
   * towards that height, and fall under gravity when there's nothing below.
   */
  private followGround(dt: number) {
    const fx = Math.sin(this.yaw);
    const fz = Math.cos(this.yaw);
    const top = this.next.y + 0.5;
    let front = -Infinity;
    let rear = -Infinity;
    for (const [i, a] of VEHICLE.axles.entries()) {
      this.ray.origin = { x: this.next.x + fx * a, y: top, z: this.next.z + fz * a };
      const hit = this.world.castRay(this.ray, RIDE_HEIGHT + 3, true, this.rapier.QueryFilterFlags.EXCLUDE_SENSORS, SOLID_QUERY, this.collider);
      const h = hit ? top - hit.timeOfImpact : -Infinity;
      if (i === 0) front = h;
      else rear = h;
    }
    const ground = Math.max(front, rear);
    const target = ground + RIDE_HEIGHT;
    this.slope = Number.isFinite(front) && Number.isFinite(rear) ? front - rear : 0;

    if (!Number.isFinite(ground) || this.next.y > target + 0.15) {
      // Airborne: fall, but never below the surface we're about to land on.
      this.grounded = false;
      this.vy = Math.max(this.vy - VEHICLE.gravity * dt, -40);
      this.next.y = Math.max(this.next.y + this.vy * dt, Number.isFinite(ground) ? target : -Infinity);
      if (this.next.y === target) this.vy = 0;
    } else {
      this.grounded = true;
      this.vy = 0;
      this.next.y = damp(this.next.y, target, VEHICLE.suspensionRate, dt);
    }
  }

  /** Instantly move the car (spawning, respawning, debug). */
  place(x: number, z: number, yaw: number, y = this.body.translation().y) {
    this.yaw = yaw;
    this.rot.setFromAxisAngle(AXIS_Y, yaw);
    const p = { x, y, z };
    this.body.setTranslation(p, true);
    this.body.setRotation(this.rot, true);
    this.body.setNextKinematicTranslation(p);
    this.body.setNextKinematicRotation(this.rot);
    this.velocity.set(0, 0, 0);
    this.steerAngle = 0;
    this.lastSafe.set(x, y, z);
    this.resting = false;
  }

  /** Wake the simulation (e.g. when someone gets in). */
  wake() {
    this.resting = false;
  }

  dispose() {
    this.world.removeCharacterController(this.kcc);
  }

  private overlaps(p: { x: number; y: number; z: number }, q: Quaternion) {
    return (
      this.world.intersectionWithShape(
        p,
        q,
        this.probe,
        this.rapier.QueryFilterFlags.EXCLUDE_SENSORS,
        undefined,
        this.collider,
      ) !== null
    );
  }

  private reset() {
    this.body.setTranslation(this.lastSafe, true);
    this.body.setNextKinematicTranslation(this.lastSafe);
    this.velocity.set(0, 0, 0);
  }
}

function toward(v: number, target: number, maxDelta: number) {
  return v > target ? Math.max(target, v - maxDelta) : Math.min(target, v + maxDelta);
}
