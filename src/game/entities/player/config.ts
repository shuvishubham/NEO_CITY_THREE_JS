// Player and camera tuning. Distances in metres, speeds in m/s, angles in radians.

export const PLAYER = {
  radius: 0.35,
  /** Half the cylinder part of the capsule: total height = 2 × (halfHeight + radius) = 1.8 m. */
  halfHeight: 0.55,
  walkSpeed: 4.2,
  runSpeed: 8.5,
  groundAccel: 45,
  groundDecel: 38,
  airAccel: 10,
  /** Stronger than real gravity: jumps feel snappy instead of floaty. */
  gravity: 24,
  jumpHeight: 1.35,
  terminalVelocity: 45,
  /** Grace period to still jump just after walking off a ledge. */
  coyoteTime: 0.12,
  /** Jump presses slightly before landing still count. */
  jumpBuffer: 0.15,
  /** Kerbs (0.2 m) and doorsteps are climbed automatically. */
  stepHeight: 0.4,
  snapToGround: 0.3,
  maxSlope: (50 * Math.PI) / 180,
  /** Turn-to-face-movement smoothing rate. */
  turnRate: 14,
  /** Below this the player is considered lost and respawned. */
  killY: -10,
  /** Fixed steps spent overlapping geometry before the safety net teleports. */
  maxStuckSteps: 8,
} as const;

/** Distance from the capsule centre (body origin) down to the feet. */
export const FEET_OFFSET = PLAYER.halfHeight + PLAYER.radius;

export const CAMERA = {
  distance: 5.5,
  /** Zoom range for the mouse wheel. Collision may pull the camera closer still. */
  minZoom: 2.5,
  maxZoom: 12,
  /** Chase camera while driving. */
  carDistance: 8,
  carFocusHeight: 1.7,
  carPitch: 0.2,
  /** Field of view widens with speed for a sense of velocity. */
  carFovBoost: 14,
  /** Look-at point above the feet (upper chest). */
  focusHeight: 1.55,
  pitch: 0.3,
  minPitch: -0.55,
  maxPitch: 1.25,
  sensitivity: 0.0024,
  wheelSensitivity: 0.004,
  /** Collision probe radius; keeps the near plane out of walls. */
  radius: 0.35,
  followRateXZ: 18,
  followRateY: 9,
  /** Ease back out after an obstruction clears (snaps in instantly). */
  zoomOutRate: 5,
} as const;
