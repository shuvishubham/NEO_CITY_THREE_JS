import { clamp01, damp, lerp } from "../../core/math";
import { PLAYER } from "./config";
import type { Locomotion } from "./PlayerController";

/**
 * Joint angles in radians. Swing angles are "forward positive" (a positive
 * leg/arm angle swings the limb in front of the body); bends are positive.
 */
export interface Pose {
  bob: number;
  lean: number;
  headPitch: number;
  armL: number;
  armR: number;
  elbowL: number;
  elbowR: number;
  spreadL: number;
  spreadR: number;
  legL: number;
  legR: number;
  kneeL: number;
  kneeR: number;
}

const zeroPose = (): Pose => ({
  bob: 0, lean: 0, headPitch: 0,
  armL: 0, armR: 0, elbowL: 0, elbowR: 0, spreadL: 0, spreadR: 0,
  legL: 0, legR: 0, kneeL: 0, kneeR: 0,
});

export interface AnimationInput {
  locomotion: Locomotion;
  horizontalSpeed: number;
  verticalSpeed: number;
}

/**
 * Procedural idle / walk / run / jump / fall. The gait phase advances with
 * distance actually travelled, so feet don't slide and the character doesn't
 * "run" in place against a wall. Every joint eases towards its target, which
 * blends the states without explicit transitions.
 */
export class PlayerAnimator {
  readonly pose = zeroPose();
  private readonly target = zeroPose();
  private phase = 0;
  private time = 0;
  /** Foot strikes so far (audio listens for changes). */
  steps = 0;

  update(dt: number, s: AnimationInput) {
    this.time += dt;
    const t = this.target;
    const airborne = s.locomotion === "jump" || s.locomotion === "fall";
    const speed = airborne ? 0 : s.horizontalSpeed;

    const move = clamp01(speed / PLAYER.walkSpeed);
    const run = clamp01((speed - PLAYER.walkSpeed) / (PLAYER.runSpeed - PLAYER.walkSpeed));
    const stride = lerp(1.6, 2.6, run); // metres per full gait cycle
    const before = Math.sin(this.phase);
    this.phase = (this.phase + ((speed * dt) / stride) * Math.PI * 2) % (Math.PI * 2);
    // A foot lands each time the gait crosses zero.
    if (speed > 0.5 && Math.sign(Math.sin(this.phase)) !== Math.sign(before)) this.steps++;
    const sin = Math.sin(this.phase);
    const cos = Math.cos(this.phase);

    const legAmp = lerp(0.5, 0.95, run) * move;
    const armAmp = lerp(0.4, 1.05, run) * move;
    const knee = lerp(0.55, 1.35, run) * move;
    t.legL = sin * legAmp;
    t.legR = -sin * legAmp;
    // Knee bends while the leg swings forward (recovery phase).
    t.kneeL = Math.max(0, cos) * knee + 0.05;
    t.kneeR = Math.max(0, -cos) * knee + 0.05;
    t.armL = -sin * armAmp;
    t.armR = sin * armAmp;
    t.elbowL = t.elbowR = lerp(0.2, 1.4, run) * move + 0.12;
    t.spreadL = t.spreadR = 0.06;
    t.lean = run * 0.2 + move * 0.04;
    t.bob = Math.abs(cos) * lerp(0.03, 0.08, run) * move - lerp(0, 0.04, run);
    t.headPitch = -t.lean * 0.6;

    // Idle: breathing and a slow weight shift, faded out as movement starts.
    const idle = 1 - move;
    t.bob += Math.sin(this.time * 2.1) * 0.008 * idle;
    t.armL += Math.sin(this.time * 1.05) * 0.04 * idle;
    t.armR -= Math.sin(this.time * 1.05 + 0.6) * 0.04 * idle;
    t.headPitch += Math.sin(this.time * 0.7) * 0.03 * idle;

    if (airborne) {
      const rising = s.locomotion === "jump";
      t.legL = rising ? 0.7 : 0.35;
      t.kneeL = rising ? 1.2 : 0.5;
      t.legR = rising ? -0.25 : -0.1;
      t.kneeR = rising ? 0.5 : 0.25;
      t.armL = t.armR = rising ? 0.9 : 0.35;
      t.elbowL = t.elbowR = 0.5;
      t.spreadL = t.spreadR = rising ? 0.35 : 0.8;
      t.lean = rising ? 0.08 : -0.05;
      t.bob = 0;
      t.headPitch = rising ? -0.1 : 0.12;
    }

    const rate = airborne ? 12 : 16;
    const p = this.pose as unknown as Record<string, number>;
    const q = t as unknown as Record<string, number>;
    for (const k in p) p[k] = damp(p[k], q[k], rate, dt);
  }
}
