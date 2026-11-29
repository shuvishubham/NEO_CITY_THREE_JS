// Arcade car tuning. Distances in metres, speeds in m/s, angles in radians.
// Deliberately not realistic: quick to accelerate, grippy, forgiving.

export const VEHICLE = {
  /**
   * Collision box half-extents (x = width, y = height, z = length). The box
   * floats `clearance` above the ground: it meets walls and posts but never
   * drags on the road (no snagging on collider seams), and kerbs pass under it.
   */
  half: [0.95, 0.6, 2.1] as [number, number, number],
  clearance: 0.25,
  /** Ground probes at the axles (local z). */
  axles: [1.35, -1.35] as [number, number],
  wheelBase: 2.7,
  wheelRadius: 0.34,

  maxSpeed: 28, // ≈100 km/h: plenty for a compact city
  maxReverse: 9,
  accel: 13,
  reverseAccel: 7,
  /** S while rolling forward (or W while reversing). */
  brakeDecel: 26,
  /** Space: hard brake that also loosens rear grip for slides. */
  handbrakeDecel: 22,
  coastDecel: 2.5,
  drag: 0.006,

  /** Steering lock shrinks with speed so high-speed turns stay stable. */
  maxSteerLow: 0.6,
  maxSteerHigh: 0.17,
  steerRate: 7,
  steerReturn: 10,
  /** How fast sideways velocity is scrubbed (1/s): high = on rails. */
  grip: 14,
  slideGrip: 2.2,
  /** Caps yaw rate at speed so turns never snap. */
  maxLateralAccel: 20,

  gravity: 25,
  /** How quickly ride height follows the ground (kerbs). */
  suspensionRate: 18,
  /** Fraction of speed kept after a collision (scraping along walls). */
  wallFriction: 0.9,

  /** How close (from the body's edge) the player must be to get in. */
  enterReach: 1.6,
  /** Reach (from the body's edge) to take a car from an AI driver. */
  takeReach: 2,
  /** AI cars slower than this can be stopped and taken (≈25 km/h). */
  takeMaxSpeed: 7,
  /** E while moving brakes first; the driver gets out below this speed. */
  exitSpeed: 1.5,
  killY: -5,
} as const;

/** Body origin (collider centre) height above the ground it rests on. */
export const RIDE_HEIGHT = VEHICLE.clearance + VEHICLE.half[1];

/** Original paint options. */
export const CAR_COLORS = ["#d8423a", "#2a8c82", "#e3b23c", "#e9e6de", "#2f4f7c", "#7a3e8e", "#3d3f45"] as const;
