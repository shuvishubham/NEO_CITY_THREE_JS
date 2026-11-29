// Central engine constants. Gameplay tuning lives with its own systems later.

export const RENDER = {
  /** Device-pixel-ratio bounds; PerformanceMonitor moves between them at runtime. */
  minDpr: 1,
  maxDpr: 2,
  fov: 60,
  near: 0.2,
  far: 2500,
} as const;

export const PHYSICS = {
  gravity: [0, -9.81, 0] as [number, number, number],
  /** Fixed physics step (seconds). Decouples simulation from display refresh rate. */
  timeStep: 1 / 60,
} as const;

export const SCENE = {
  /** Initial camera pose before the player camera takes over on the first frame. */
  cameraStart: [28, 4, 60] as [number, number, number],
} as const;
