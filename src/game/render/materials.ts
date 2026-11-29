import {
  AdditiveBlending,
  CanvasTexture,
  DoubleSide,
  MeshBasicMaterial,
  MeshStandardMaterial,
  type Material,
} from "three";
import type { CityMaterial } from "../world/city/generateCity";

/** Shared animation uniform for the city's shader patches. */
export interface CityUniforms {
  uTime: { value: number };
}

/**
 * Wind: tops of instanced foliage / grass sway, bases stay put. Phase comes
 * from each instance's world position so neighbours move out of step.
 */
function addSway(material: MeshStandardMaterial, uniforms: CityUniforms, amplitude: number, baseOffset: number) {
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = uniforms.uTime;
    shader.vertexShader = `uniform float uTime;\n${shader.vertexShader}`.replace(
      "#include <begin_vertex>",
      `#include <begin_vertex>
      #ifdef USE_INSTANCING
        vec3 swayOrigin = vec3(instanceMatrix[3][0], instanceMatrix[3][1], instanceMatrix[3][2]);
      #else
        vec3 swayOrigin = vec3(0.0);
      #endif
      float swayH = clamp(position.y + ${baseOffset.toFixed(2)}, 0.0, 2.0);
      float gust = sin(uTime * 1.6 + swayOrigin.x * 0.35 + swayOrigin.z * 0.27) + 0.5 * sin(uTime * 2.9 + swayOrigin.z * 0.5);
      transformed.x += gust * swayH * ${amplitude.toFixed(3)};
      transformed.z += cos(uTime * 1.3 + swayOrigin.x * 0.21) * swayH * ${(amplitude * 0.6).toFixed(3)};`,
    );
  };
  material.customProgramCacheKey = () => `sway-${amplitude}-${baseOffset}`;
}

/** Fountain water: rippling normals from world position + time (no UVs needed). */
function addRipples(material: MeshStandardMaterial, uniforms: CityUniforms) {
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = uniforms.uTime;
    shader.vertexShader = `varying vec3 vRippleWorld;\n${shader.vertexShader}`.replace(
      "#include <worldpos_vertex>",
      `#include <worldpos_vertex>
      vRippleWorld = (modelMatrix * vec4(transformed, 1.0)).xyz;`,
    );
    shader.fragmentShader = `uniform float uTime;\nvarying vec3 vRippleWorld;\n${shader.fragmentShader}`.replace(
      "#include <normal_fragment_maps>",
      `#include <normal_fragment_maps>
      vec2 rp = vRippleWorld.xz;
      float r1 = sin(rp.x * 3.1 + uTime * 2.1) * cos(rp.y * 2.7 - uTime * 1.7);
      float r2 = sin((rp.x + rp.y) * 5.3 - uTime * 3.2);
      vec3 rippleN = normalize(vec3(r1 * 0.18 + r2 * 0.08, 1.0, r2 * 0.12 - r1 * 0.1));
      normal = normalize(normal + (viewMatrix * vec4(rippleN - vec3(0.0, 1.0, 0.0), 0.0)).xyz);`,
    );
  };
  material.customProgramCacheKey = () => "ripples";
}

function radialTexture() {
  const size = 64;
  const c = document.createElement("canvas");
  c.width = c.height = size;
  const g = c.getContext("2d")!;
  const grad = g.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  grad.addColorStop(0, "rgba(255,255,255,1)");
  grad.addColorStop(0.45, "rgba(255,255,255,0.45)");
  grad.addColorStop(1, "rgba(255,255,255,0)");
  g.fillStyle = grad;
  g.fillRect(0, 0, size, size);
  return new CanvasTexture(c);
}

/**
 * The whole city renders with a handful of materials. Colour comes from
 * vertex / instance colours, so there are no textures to load and very few
 * shader programs to compile.
 */
export function createCityMaterials(): { materials: Record<CityMaterial, Material>; uniforms: CityUniforms } {
  const uniforms: CityUniforms = { uTime: { value: 0 } };

  const foliage = new MeshStandardMaterial({ vertexColors: true, roughness: 0.9, metalness: 0 });
  addSway(foliage, uniforms, 0.025, 0.5);
  const grass = new MeshStandardMaterial({ vertexColors: true, roughness: 1, metalness: 0, side: DoubleSide });
  addSway(grass, uniforms, 0.14, 0);
  const water = new MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.04,
    metalness: 0.1,
    transparent: true,
    opacity: 0.86,
    envMapIntensity: 1.6,
  });
  addRipples(water, uniforms);

  return {
    uniforms,
    materials: {
      opaque: new MeshStandardMaterial({ vertexColors: true, roughness: 0.88, metalness: 0 }),
      glass: new MeshStandardMaterial({
        vertexColors: true,
        roughness: 0.12,
        metalness: 0.8,
        envMapIntensity: 1.3,
      }),
      // Unlit and not tone-mapped: values above 1 push past the bloom threshold.
      lit: new MeshBasicMaterial({ vertexColors: true, toneMapped: false }),
      lamp: new MeshBasicMaterial({ vertexColors: true, toneMapped: false }),
      water,
      foliage,
      grass,
      // Fake light on the ground under streetlamps at night (additive, no real lights).
      pool: new MeshBasicMaterial({
        map: radialTexture(),
        color: "#ffc98a",
        transparent: true,
        opacity: 0,
        blending: AdditiveBlending,
        depthWrite: false,
        toneMapped: false,
        polygonOffset: true,
        polygonOffsetFactor: -2,
      }),
    },
  };
}
