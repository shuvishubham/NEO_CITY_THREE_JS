import { useEffect, useMemo, useRef, useState, type ComponentRef } from "react";
import { Environment, Sky } from "@react-three/drei";
import { useFrame, useThree } from "@react-three/fiber";
import {
  BufferAttribute,
  BufferGeometry,
  PointsMaterial,
  Vector3,
  type DirectionalLight,
  type FogExp2,
  type HemisphereLight,
  type ShaderMaterial,
} from "three";
import { invalidateShadows } from "../render/shadows";
import { useGameStore, useGameStoreApi } from "../stores/GameStoreProvider";
import { CITY_SIZE } from "../world/city/config";
import { useGameWorld } from "../world/GameWorld";

// Square shadow frustum: the sun's azimuth and height both change over the
// day, so the city's footprint in light space does too.
const SHADOW_EXTENT = CITY_SIZE * 0.74;
/** Re-render the (otherwise static) shadow map when the key light turns this much. */
const SHADOW_STEP = 0.005; // radians ≈ 0.3°

const skyProps = { turbidity: 6, rayleigh: 1.4, mieCoefficient: 0.005, mieDirectionalG: 0.85 };
const tmp = new Vector3();

/** Sun / moon, sky, stars, fog and ambient light, driven by the day/night clock. */
export function Atmosphere() {
  const world = useGameWorld();
  const store = useGameStoreApi();
  const gl = useThree((s) => s.gl);
  const scene = useThree((s) => s.scene);
  const quality = useGameStore((s) => s.quality);
  const mapSize = quality === "high" ? 4096 : 2048;

  const key = useRef<DirectionalLight>(null);
  const hemi = useRef<HemisphereLight>(null);
  const fog = useRef<FogExp2>(null);
  const sky = useRef<ComponentRef<typeof Sky>>(null);
  const lastShadowDir = useRef(new Vector3());
  const lastPublished = useRef(-1);

  // The environment map (glass/paint reflections) is re-captured once per in-game hour.
  const [envHour, setEnvHour] = useState(() => Math.floor(world.time.hour));
  const envSun = useMemo(() => {
    const t = world.time;
    const saved = t.hour;
    t.set(envHour + 0.5);
    const p = t.state.sunDir.clone().multiplyScalar(100).toArray();
    t.set(saved);
    return p as [number, number, number];
  }, [envHour, world]);

  const stars = useMemo(() => {
    const n = 1400;
    const pos = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      // Upper hemisphere only.
      const u = Math.random() * 2 * Math.PI;
      const v = Math.acos(Math.random() * 0.95);
      pos[i * 3] = Math.sin(v) * Math.cos(u) * 900;
      pos[i * 3 + 1] = Math.cos(v) * 900;
      pos[i * 3 + 2] = Math.sin(v) * Math.sin(u) * 900;
    }
    const g = new BufferGeometry();
    g.setAttribute("position", new BufferAttribute(pos, 3));
    const m = new PointsMaterial({
      color: "#dfe8ff",
      size: 1.6,
      sizeAttenuation: false,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      fog: false,
    });
    return { g, m };
  }, []);
  useEffect(
    () => () => {
      stars.g.dispose();
      stars.m.dispose();
    },
    [stars],
  );

  useEffect(() => {
    // The key light moves, so shadows are re-rendered on demand (see useFrame).
    gl.shadowMap.autoUpdate = false;
    gl.shadowMap.needsUpdate = true;
    return () => {
      gl.shadowMap.autoUpdate = true;
    };
  }, [gl, mapSize]);

  useFrame((_, delta) => {
    const state = store.getState();
    const t = world.time;
    if (state.timeRequest !== null) {
      t.set(state.timeRequest);
      state.requestTime(null);
    }
    t.running = state.settings.dayNight;
    t.dayLength = state.settings.dayLength * 60;
    // The clock runs during play and behind the main menu, not while paused.
    t.update(!state.paused || !state.started ? Math.min(delta, 0.1) : 0);
    const d = t.state;

    const light = key.current;
    if (light) {
      light.position.copy(d.keyDir).multiplyScalar(320);
      light.color.copy(d.keyColor);
      light.intensity = d.keyIntensity;
      if (lastShadowDir.current.angleTo(d.keyDir) > SHADOW_STEP) {
        lastShadowDir.current.copy(d.keyDir);
        invalidateShadows(gl);
      }
    }
    if (hemi.current) {
      hemi.current.color.copy(d.hemiSky);
      hemi.current.groundColor.copy(d.hemiGround);
      hemi.current.intensity = d.hemiIntensity;
    }
    if (fog.current) {
      fog.current.color.copy(d.fogColor);
      fog.current.density = d.fogDensity;
    }
    scene.environmentIntensity = d.envIntensity;
    const skyMat = sky.current?.material as ShaderMaterial | undefined;
    skyMat?.uniforms.sunPosition.value.copy(tmp.copy(d.sunDir).multiplyScalar(100));
    stars.m.opacity = d.night * 0.9;

    const h = Math.floor(t.hour);
    if (h !== envHour) setEnvHour(h);
    // Publish the clock in 5-minute steps (HUD, settings).
    const rounded = Math.round(t.hour * 12) / 12;
    if (rounded !== lastPublished.current) {
      lastPublished.current = rounded;
      state.setClock(rounded);
    }
  });

  return (
    <>
      <Sky ref={sky} {...skyProps} sunPosition={[0, 1, 0]} distance={1200} />
      <points geometry={stars.g} material={stars.m} renderOrder={-1} />
      <Environment key={envHour} resolution={128} frames={1}>
        <Sky {...skyProps} sunPosition={envSun} />
      </Environment>
      <fogExp2 ref={fog} attach="fog" args={["#c4cbd3", 0.0016]} />
      <hemisphereLight ref={hemi} args={["#a9c6ff", "#7d6a52", 0.42]} />
      <directionalLight
        // Remount on tier change so the shadow map is reallocated at the new size.
        key={mapSize}
        ref={key}
        castShadow
        shadow-mapSize={[mapSize, mapSize]}
        shadow-camera-left={-SHADOW_EXTENT}
        shadow-camera-right={SHADOW_EXTENT}
        shadow-camera-top={SHADOW_EXTENT}
        shadow-camera-bottom={-SHADOW_EXTENT}
        shadow-camera-near={50}
        shadow-camera-far={700}
        shadow-bias={-0.0004}
        shadow-normalBias={0.05}
        // Soft edges: three's PCF samples a disk scaled by this radius.
        shadow-radius={quality === "high" ? 3 : 1.5}
      />
    </>
  );
}
