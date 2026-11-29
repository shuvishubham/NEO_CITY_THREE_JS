import { useEffect, useMemo, useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import {
  AdditiveBlending,
  BoxGeometry,
  CanvasTexture,
  BufferAttribute,
  BufferGeometry,
  Color,
  DoubleSide,
  InstancedBufferAttribute,
  Matrix4,
  MeshLambertMaterial,
  Object3D,
  PlaneGeometry,
  PointsMaterial,
  ShaderMaterial,
  Vector3,
  type InstancedMesh,
  type Points,
  type SpotLight,
} from "three";
import { Rng } from "../core/rng";
import { useGameStore } from "../stores/GameStoreProvider";
import { CITY } from "../world/city/config";
import { generateLayout } from "../world/city/layout";
import { useGameWorld } from "../world/GameWorld";

const dummy = new Object3D();
const tmp = new Vector3();

/** Soft round sprite so points aren't drawn as squares up close. */
let dotTexture: CanvasTexture | null = null;
function dot() {
  if (!dotTexture) {
    const c = document.createElement("canvas");
    c.width = c.height = 32;
    const g = c.getContext("2d")!;
    const grad = g.createRadialGradient(16, 16, 0, 16, 16, 16);
    grad.addColorStop(0, "rgba(255,255,255,1)");
    grad.addColorStop(0.5, "rgba(255,255,255,0.6)");
    grad.addColorStop(1, "rgba(255,255,255,0)");
    g.fillStyle = grad;
    g.fillRect(0, 0, 32, 32);
    dotTexture = new CanvasTexture(c);
  }
  return dotTexture;
}

/** Sky and street life: clouds, birds, motes/fireflies, fountain spray, tyre smoke, headlights. */
export function Ambience() {
  const particles = useGameStore((s) => s.settings.particles);
  const quality = useGameStore((s) => s.quality);
  return (
    <>
      <Clouds />
      {particles && (
        <>
          <Birds />
          <Motes />
          <FountainSpray />
          <TireSmoke />
        </>
      )}
      {quality === "high" && <HeadlightSpot />}
    </>
  );
}

// ── Clouds ─────────────────────────────────────────────────────────────────

const CLOUD_DAY = new Color("#ffffff");
const CLOUD_GOLD = new Color("#ffd0ad");
const CLOUD_NIGHT = new Color("#2c3656");

/** Blocky voxel clouds drifting overhead, tinted by the time of day. */
function Clouds() {
  const world = useGameWorld();
  const mesh = useRef<InstancedMesh>(null);
  const data = useMemo(() => {
    const rng = new Rng(77);
    const boxes: { x: number; y: number; z: number; sx: number; sy: number; sz: number }[] = [];
    for (let c = 0; c < 34; c++) {
      const cx = rng.range(-800, 800);
      const cz = rng.range(-800, 800);
      const cy = rng.range(150, 200);
      for (let i = rng.int(3, 6); i > 0; i--) {
        boxes.push({
          x: cx + rng.range(-25, 25),
          y: cy + rng.range(-3, 5),
          z: cz + rng.range(-18, 18),
          sx: rng.range(18, 45),
          sy: rng.range(6, 11),
          sz: rng.range(14, 32),
        });
      }
    }
    return boxes;
  }, []);
  const geometry = useMemo(() => new BoxGeometry(1, 1, 1), []);
  const material = useMemo(() => new MeshLambertMaterial({ color: "#fff", fog: false, transparent: true, opacity: 0.92 }), []);
  useEffect(
    () => () => {
      geometry.dispose();
      material.dispose();
    },
    [geometry, material],
  );

  useFrame((state) => {
    const m = mesh.current;
    if (!m) return;
    const t = state.clock.elapsedTime;
    data.forEach((b, i) => {
      // Slow drift east, wrapping around a 1.6 km square.
      const x = ((b.x + t * 2.5 + 800) % 1600) - 800;
      dummy.position.set(x, b.y, b.z);
      dummy.scale.set(b.sx, b.sy, b.sz);
      dummy.updateMatrix();
      m.setMatrixAt(i, dummy.matrix);
    });
    m.instanceMatrix.needsUpdate = true;
    const d = world.time.state;
    material.color.copy(CLOUD_NIGHT).lerp(CLOUD_DAY, 1 - d.night).lerp(CLOUD_GOLD, d.golden * 0.7);
  });

  return <instancedMesh ref={mesh} args={[geometry, material, data.length]} frustumCulled={false} />;
}

// ── Birds ──────────────────────────────────────────────────────────────────

/** Two small flocks circling between the towers by day. */
function Birds() {
  const world = useGameWorld();
  const bodies = useRef<InstancedMesh>(null);
  const wings = useRef<InstancedMesh>(null);
  const flocks = useMemo(
    () => [
      { cx: -20, cz: -30, r: 70, y: 55, speed: 0.22, n: 7 },
      { cx: 60, cz: 60, r: 90, y: 72, speed: -0.17, n: 6 },
    ],
    [],
  );
  const total = flocks.reduce((n, f) => n + f.n, 0);
  const geo = useMemo(() => ({ body: new BoxGeometry(0.25, 0.18, 0.6), wing: new BoxGeometry(0.7, 0.05, 0.3).translate(0.35, 0, 0) }), []);
  const material = useMemo(() => new MeshLambertMaterial({ color: "#2b2d33" }), []);
  useEffect(
    () => () => {
      geo.body.dispose();
      geo.wing.dispose();
      material.dispose();
    },
    [geo, material],
  );

  useFrame((state) => {
    const b = bodies.current;
    const w = wings.current;
    if (!b || !w) return;
    const visible = world.time.state.night < 0.5;
    b.visible = w.visible = visible;
    if (!visible) return;
    const t = state.clock.elapsedTime;
    let i = 0;
    for (const f of flocks) {
      for (let k = 0; k < f.n; k++, i++) {
        const a = t * f.speed + k * 0.35;
        const x = f.cx + Math.cos(a) * (f.r + Math.sin(k * 1.7) * 6);
        const z = f.cz + Math.sin(a) * (f.r + Math.sin(k * 1.7) * 6);
        const y = f.y + Math.sin(t * 0.8 + k) * 2.5;
        const heading = Math.atan2(-Math.sin(a) * Math.sign(f.speed), Math.cos(a) * Math.sign(f.speed));
        dummy.position.set(x, y, z);
        dummy.rotation.set(0, heading, 0);
        dummy.scale.setScalar(1);
        dummy.updateMatrix();
        b.setMatrixAt(i, dummy.matrix);
        const flap = Math.sin(t * 9 + k * 1.3) * 0.7;
        for (const side of [0, 1]) {
          dummy.rotation.set(0, heading, side ? Math.PI - flap : flap);
          dummy.updateMatrix();
          w.setMatrixAt(i * 2 + side, dummy.matrix);
        }
      }
    }
    b.instanceMatrix.needsUpdate = true;
    w.instanceMatrix.needsUpdate = true;
  });

  return (
    <>
      <instancedMesh ref={bodies} args={[geo.body, material, total]} frustumCulled={false} />
      <instancedMesh ref={wings} args={[geo.wing, material, total * 2]} frustumCulled={false} />
    </>
  );
}

// ── Motes / fireflies ──────────────────────────────────────────────────────

const MOTE_DAY = new Color("#fff2d6");
const MOTE_NIGHT = new Color("#d8ff86");

/** Floating dust motes around the camera by day; glowing fireflies at night. */
function Motes() {
  const world = useGameWorld();
  const camera = useThree((s) => s.camera);
  const ref = useRef<Points>(null);
  const n = 220;
  const R = 18;
  const { geometry, seeds } = useMemo(() => {
    const g = new BufferGeometry();
    const pos = new Float32Array(n * 3);
    const seeds = new Float32Array(n * 3);
    for (let i = 0; i < n * 3; i++) seeds[i] = Math.random();
    g.setAttribute("position", new BufferAttribute(pos, 3));
    return { geometry: g, seeds };
  }, []);
  const material = useMemo(
    () => new PointsMaterial({ map: dot(), size: 0.09, transparent: true, opacity: 0.25, depthWrite: false, blending: AdditiveBlending, toneMapped: false }),
    [],
  );
  useEffect(
    () => () => {
      geometry.dispose();
      material.dispose();
    },
    [geometry, material],
  );

  useFrame((state) => {
    const t = state.clock.elapsedTime;
    const c = camera.position;
    const pos = geometry.getAttribute("position") as BufferAttribute;
    for (let i = 0; i < n; i++) {
      // Each mote lives in a cell that wraps around the camera: endless, no spawning.
      const wrap = (seed: number, centre: number, drift: number) => {
        const v = seed * 2 * R + drift;
        return centre - R + (((v - (centre - R)) % (2 * R)) + 2 * R) % (2 * R);
      };
      const sx = seeds[i * 3];
      const sy = seeds[i * 3 + 1];
      const sz = seeds[i * 3 + 2];
      pos.setXYZ(
        i,
        wrap(sx, c.x, t * 0.3 + Math.sin(t * 0.5 + sy * 10) * 0.6),
        Math.max(0.3, c.y - 6 + sy * 10 + Math.sin(t * 0.7 + sx * 6) * 0.4),
        wrap(sz, c.z, Math.cos(t * 0.4 + sx * 8) * 0.6),
      );
    }
    pos.needsUpdate = true;
    const night = world.time.state.night;
    material.color.copy(MOTE_DAY).lerp(MOTE_NIGHT, night).multiplyScalar(1 + night * 1.5);
    material.size = 0.09 + night * 0.08;
    material.opacity = 0.18 + night * 0.5 * (0.6 + 0.4 * Math.sin(t * 3));
  });

  return <points ref={ref} geometry={geometry} material={material} frustumCulled={false} />;
}

// ── Fountain spray ─────────────────────────────────────────────────────────

/** Water arcing out of the park fountain's top bowl (only simulated nearby). */
function FountainSpray() {
  const camera = useThree((s) => s.camera);
  const ref = useRef<Points>(null);
  const centre = useMemo(() => {
    const park = generateLayout(CITY.seed).blocks.find((b) => b.district === "park")!;
    return new Vector3((park.inner.x0 + park.inner.x1) / 2, CITY.curb + 3.6, (park.inner.z0 + park.inner.z1) / 2);
  }, []);
  const n = 260;
  const state = useMemo(() => {
    const g = new BufferGeometry();
    g.setAttribute("position", new BufferAttribute(new Float32Array(n * 3), 3));
    const vel = new Float32Array(n * 3);
    const pos = g.getAttribute("position") as BufferAttribute;
    const reset = (i: number, age: number) => {
      const a = Math.random() * Math.PI * 2;
      const r = 0.6 + Math.random() * 0.9;
      vel[i * 3] = Math.cos(a) * r;
      vel[i * 3 + 1] = 3.6 + Math.random() * 1.4;
      vel[i * 3 + 2] = Math.sin(a) * r;
      pos.setXYZ(i, centre.x + vel[i * 3] * age, centre.y + vel[i * 3 + 1] * age - 4.9 * age * age, centre.z + vel[i * 3 + 2] * age);
    };
    for (let i = 0; i < n; i++) reset(i, Math.random() * 1.5);
    return { g, vel, reset };
  }, [centre]);
  const material = useMemo(
    () => new PointsMaterial({ map: dot(), color: "#d8f0ff", size: 0.12, transparent: true, opacity: 0.8, depthWrite: false }),
    [],
  );
  useEffect(
    () => () => {
      state.g.dispose();
      material.dispose();
    },
    [state, material],
  );

  useFrame((_, delta) => {
    const p = ref.current;
    if (!p) return;
    p.visible = camera.position.distanceTo(centre) < 140;
    if (!p.visible) return;
    const dt = Math.min(delta, 0.05);
    const pos = state.g.getAttribute("position") as BufferAttribute;
    const v = state.vel;
    for (let i = 0; i < n; i++) {
      v[i * 3 + 1] -= 9.8 * dt;
      pos.setXYZ(i, pos.getX(i) + v[i * 3] * dt, pos.getY(i) + v[i * 3 + 1] * dt, pos.getZ(i) + v[i * 3 + 2] * dt);
      if (pos.getY(i) < CITY.curb + 0.5) state.reset(i, 0);
    }
    pos.needsUpdate = true;
  });

  return <points ref={ref} geometry={state.g} material={material} frustumCulled={false} />;
}

// ── Tyre smoke ─────────────────────────────────────────────────────────────

const SMOKE_MAX = 48;

/** Puffs from the rear wheels when the player's car brakes hard or slides. */
function TireSmoke() {
  const world = useGameWorld();
  const camera = useThree((s) => s.camera);
  const mesh = useRef<InstancedMesh>(null);
  const puffs = useMemo(() => Array.from({ length: SMOKE_MAX }, () => ({ x: 0, y: -100, z: 0, age: 9, life: 1, vy: 0 })), []);
  const next = useRef(0);
  const emit = useRef(0);
  const { geometry, material, alpha } = useMemo(() => {
    const g = new PlaneGeometry(1, 1);
    const alpha = new InstancedBufferAttribute(new Float32Array(SMOKE_MAX), 1);
    g.setAttribute("aAlpha", alpha);
    const m = new ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: DoubleSide,
      uniforms: { uColor: { value: new Color("#c9c9c9") } },
      vertexShader: `
        attribute float aAlpha; varying float vA; varying vec2 vUv;
        void main() { vUv = uv; vA = aAlpha; gl_Position = projectionMatrix * viewMatrix * modelMatrix * instanceMatrix * vec4(position, 1.0); }`,
      fragmentShader: `
        uniform vec3 uColor; varying float vA; varying vec2 vUv;
        void main() { float d = length(vUv - 0.5) * 2.0; float a = smoothstep(1.0, 0.2, d) * vA; if (a < 0.01) discard; gl_FragColor = vec4(uColor, a); }`,
    });
    return { geometry: g, material: m, alpha };
  }, []);
  useEffect(
    () => () => {
      geometry.dispose();
      material.dispose();
    },
    [geometry, material],
  );

  useFrame((_, delta) => {
    const m = mesh.current;
    if (!m) return;
    const dt = Math.min(delta, 0.05);
    const car = world.player.driving;
    if (car) {
      const c = car.controller;
      const speed = Math.abs(c.speed);
      // Sliding: travelling noticeably sideways relative to where the car points.
      const sliding = Math.hypot(c.velocity.x, c.velocity.z) > 2 && Math.abs(Math.sin(Math.atan2(c.velocity.x, c.velocity.z) - c.yaw)) > 0.25;
      const rate = (c.input.brake && speed > 5) || (sliding && speed > 6) ? 30 : c.impact > 4 ? 20 : 0;
      emit.current += rate * dt;
      const t = car.body.translation();
      const fx = Math.sin(c.yaw);
      const fz = Math.cos(c.yaw);
      while (emit.current >= 1) {
        emit.current -= 1;
        const side = next.current % 2 ? 0.8 : -0.8;
        const p = puffs[next.current];
        next.current = (next.current + 1) % SMOKE_MAX;
        p.x = t.x - fx * 1.35 + fz * side + (Math.random() - 0.5) * 0.3;
        p.z = t.z - fz * 1.35 - fx * side + (Math.random() - 0.5) * 0.3;
        p.y = t.y - 0.55;
        p.age = 0;
        p.life = 0.9 + Math.random() * 0.6;
        p.vy = 0.6 + Math.random() * 0.5;
      }
    }
    const q = camera.quaternion;
    puffs.forEach((p, i) => {
      p.age += dt;
      const k = p.age / p.life;
      if (k >= 1) {
        alpha.setX(i, 0);
        dummy.scale.setScalar(0.001);
      } else {
        p.y += p.vy * dt;
        alpha.setX(i, (1 - k) * 0.45);
        dummy.scale.setScalar(0.6 + k * 2.4);
      }
      dummy.position.set(p.x, p.y, p.z);
      dummy.quaternion.copy(q); // billboard
      dummy.updateMatrix();
      m.setMatrixAt(i, dummy.matrix);
    });
    alpha.needsUpdate = true;
    m.instanceMatrix.needsUpdate = true;
  });

  return <instancedMesh ref={mesh} args={[geometry, material, SMOKE_MAX]} frustumCulled={false} renderOrder={2} />;
}

// ── Headlight spotlight ────────────────────────────────────────────────────

const ahead = new Matrix4();

/**
 * One real spotlight for the car the player is driving, at night (the other
 * cars get the cheap fake beams in their model). Always mounted, so turning
 * it on never changes the light count (which would recompile every shader).
 */
function HeadlightSpot() {
  const world = useGameWorld();
  const light = useRef<SpotLight>(null);
  const target = useMemo(() => new Object3D(), []);
  useFrame(() => {
    const l = light.current;
    if (!l) return;
    const car = world.player.driving;
    const lamps = world.time.state.lamps;
    l.intensity = car ? lamps * 60 : 0;
    if (!car) return;
    const t = car.body.translation();
    const yaw = car.controller.yaw;
    ahead.makeRotationY(yaw);
    l.position.copy(tmp.set(0, 0.2, 2.2).applyMatrix4(ahead)).add(t as Vector3);
    target.position.copy(tmp.set(0, -1.2, 14).applyMatrix4(ahead)).add(t as Vector3);
    target.updateMatrixWorld();
  });
  return (
    <>
      <primitive object={target} />
      <spotLight ref={light} target={target} color="#fff1d6" angle={0.55} penumbra={0.6} distance={45} decay={1.4} intensity={0} />
    </>
  );
}
