import type { WebGLRenderer } from "three";

/**
 * Shadows are rendered on demand (see Atmosphere's StaticShadows). Call this
 * whenever static shadow casters are added, removed or moved.
 */
export function invalidateShadows(gl: WebGLRenderer) {
  gl.shadowMap.needsUpdate = true;
}
