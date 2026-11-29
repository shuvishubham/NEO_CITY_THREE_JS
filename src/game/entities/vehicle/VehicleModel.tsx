import { useEffect, useMemo, useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import {
  AdditiveBlending,
  BufferAttribute,
  CircleGeometry,
  Color,
  ConeGeometry,
  DoubleSide,
  MeshBasicMaterial,
  Vector3,
  MeshStandardMaterial,
  Object3D,
  type BufferGeometry,
  type Group,
  type InstancedMesh,
  type Mesh,
} from "three";
import { MeshBuilder, rgb, shade, type RGB } from "../../core/MeshBuilder";
import { damp } from "../../core/math";
import { VEHICLE } from "./config";
import { useGameWorld } from "../../world/GameWorld";

/** What the model needs to animate: satisfied by player cars and AI traffic. */
export interface VehicleVisualState {
  readonly speed: number;
  readonly steerAngle: number;
  readonly wheelSpin: number;
  readonly braking: boolean;
  readonly reversing: boolean;
  /** Front-minus-rear ground height (kerbs). */
  readonly slope: number;
}

// Original compact voxel hatchback. Origin on the ground, facing local +z.
const DARK = rgb("#25272b");
const TRIM = rgb("#3a3d43");
const CHROME = rgb("#b9bcc2");
const PLATE = rgb("#e8e4d6");
const TIRE = rgb("#1c1d20");
const HUB = rgb("#9a9ea6");
const GLASS = rgb("#1d2b38");
const WHITE: RGB = [1, 1, 1];

type Box = [number, number, number, number, number, number, RGB];

function build(boxes: Box[]): BufferGeometry {
  const b = new MeshBuilder();
  for (const [x0, y0, z0, x1, y1, z1, c] of boxes) b.box(x0, y0, z0, x1, y1, z1, c);
  return b.build();
}

function bodyGeometry(paint: RGB): BufferGeometry {
  const lower = shade(paint, 0.82);
  return build([
    [-0.8, 0.18, -1.9, 0.8, 0.34, 1.9, DARK], // undercarriage
    [-0.95, 0.34, -2.05, 0.95, 0.62, 2.05, lower], // sills / lower body
    [-0.95, 0.62, -2.05, 0.95, 0.96, 2.05, paint], // main body
    [-0.9, 0.96, 0.75, 0.9, 1.0, 2.0, paint], // bonnet lip
    [-0.98, 0.3, 2.0, 0.98, 0.52, 2.15, TRIM], // front bumper
    [-0.98, 0.3, -2.15, 0.98, 0.52, -2.0, TRIM], // rear bumper
    [-0.42, 0.56, 2.05, 0.42, 0.78, 2.09, DARK], // grille
    [-0.26, 0.36, 2.15, 0.26, 0.48, 2.17, PLATE],
    [-0.26, 0.56, -2.1, 0.26, 0.68, -2.06, PLATE],
    // Cabin frame: roof and pillars around the glass box.
    [-0.86, 1.4, -1.0, 0.86, 1.48, 0.72, paint],
    [-0.86, 0.96, 0.62, -0.74, 1.4, 0.72, paint],
    [0.74, 0.96, 0.62, 0.86, 1.4, 0.72, paint],
    [-0.86, 0.96, -1.0, -0.74, 1.4, -0.9, paint],
    [0.74, 0.96, -1.0, 0.86, 1.4, -0.9, paint],
    [-0.86, 0.96, -0.2, -0.8, 1.4, -0.1, paint],
    [0.8, 0.96, -0.2, 0.86, 1.4, -0.1, paint],
    // Mirrors and door handles.
    [0.86, 0.98, 0.45, 1.06, 1.1, 0.6, paint],
    [-1.06, 0.98, 0.45, -0.86, 1.1, 0.6, paint],
    [0.95, 0.8, 0.1, 0.97, 0.84, 0.32, CHROME],
    [-0.97, 0.8, 0.1, -0.95, 0.84, 0.32, CHROME],
    [0.95, 0.8, -0.85, 0.97, 0.84, -0.63, CHROME],
    [-0.97, 0.8, -0.85, -0.95, 0.84, -0.63, CHROME],
    // Glass cabin (inside the pillars), merged into the body mesh.
    [-0.8, 0.96, -0.95, 0.8, 1.4, 0.67, GLASS],
    // Wheel arches.
    [-0.97, 0.34, 1.0, 0.97, 0.7, 1.7, shade(paint, 0.7)],
    [-0.97, 0.34, -1.7, 0.97, 0.7, -1.0, shade(paint, 0.7)],
  ]);
}

function wheelGeometry(): BufferGeometry {
  // Octagon-ish voxel tyre from two crossed boxes, plus a hub cap on both sides.
  return build([
    [-0.14, -0.34, -0.22, 0.14, 0.34, 0.22, TIRE],
    [-0.14, -0.22, -0.34, 0.14, 0.22, 0.34, TIRE],
    [-0.16, -0.12, -0.12, 0.16, 0.12, 0.12, HUB],
    [-0.165, -0.04, -0.2, 0.165, 0.04, 0.2, HUB],
  ]);
}

const WHEELS: [number, number, boolean][] = [
  [0.84, 1.35, true],
  [-0.84, 1.35, true],
  [0.84, -1.35, false],
  [-0.84, -1.35, false],
];

// Light colours are baked into vertex colours (>1 = bloom). Brake and
// reverse glow are separate overlays that only draw while active.
const HEAD = rgb("#fff1d6", 2.4);
const TAIL = rgb("#ff2a1f", 0.7);
const REVERSE_DIM = rgb("#ffffff", 0.25);
const BRAKE_GLOW = new Color("#ff2a1f").multiplyScalar(3.3);
const REVERSE_GLOW = new Color("#ffffff").multiplyScalar(2.2);

/**
 * Geometry and static materials shared by every car (paint is baked per
 * colour and cached). Each car then costs ~4 draw calls: shadow, body,
 * lights and one instanced mesh for its four wheels.
 */
const shared = {
  bodies: new Map<string, BufferGeometry>(),
  body(color: string) {
    let g = this.bodies.get(color);
    if (!g) this.bodies.set(color, (g = bodyGeometry(rgb(color))));
    return g;
  },
  wheel: null as BufferGeometry | null,
  lights: null as BufferGeometry | null,
  brake: null as BufferGeometry | null,
  reverse: null as BufferGeometry | null,
  paint: null as MeshStandardMaterial | null,
  lit: null as MeshBasicMaterial | null,
  shadow: null as MeshBasicMaterial | null,
};

function getShared() {
  shared.wheel ??= wheelGeometry();
  shared.lights ??= build([
    [-0.88, 0.7, 2.05, -0.5, 0.86, 2.08, HEAD],
    [0.5, 0.7, 2.05, 0.88, 0.86, 2.08, HEAD],
    [-0.9, 0.72, -2.08, -0.52, 0.88, -2.05, TAIL],
    [0.52, 0.72, -2.08, 0.9, 0.88, -2.05, TAIL],
    [-0.5, 0.74, -2.075, -0.36, 0.86, -2.05, REVERSE_DIM],
    [0.36, 0.74, -2.075, 0.5, 0.86, -2.05, REVERSE_DIM],
  ]);
  shared.brake ??= build([
    [-0.91, 0.71, -2.09, -0.51, 0.89, -2.08, WHITE],
    [0.51, 0.71, -2.09, 0.91, 0.89, -2.08, WHITE],
  ]);
  shared.reverse ??= build([
    [-0.51, 0.73, -2.085, -0.35, 0.87, -2.075, WHITE],
    [0.35, 0.73, -2.085, 0.51, 0.87, -2.075, WHITE],
  ]);
  shared.paint ??= new MeshStandardMaterial({ vertexColors: true, roughness: 0.42, metalness: 0.2 });
  shared.lit ??= new MeshBasicMaterial({ vertexColors: true, toneMapped: false });
  shared.shadow ??= new MeshBasicMaterial({ color: "#000", transparent: true, opacity: 0.32, depthWrite: false });
  return shared as { [K in keyof typeof shared]: NonNullable<(typeof shared)[K]> };
}

/**
 * Fake headlight beams: two cones fading out along their length plus a soft
 * pool of light on the road, merged into ONE mesh with the fade baked into
 * vertex alpha. Shared by every car; on from dusk to dawn, and only drawn for
 * cars near the camera.
 */
const beams = { geometry: null as BufferGeometry | null, material: null as MeshBasicMaterial | null, level: -1 };
const BEAM_RANGE = 90;

function withAlpha(g: BufferGeometry, alpha: (x: number, y: number, z: number) => number) {
  const pos = g.getAttribute("position");
  const colors = new Float32Array(pos.count * 4);
  for (let i = 0; i < pos.count; i++) {
    colors.set([1, 0.94, 0.82, alpha(pos.getX(i), pos.getY(i), pos.getZ(i))], i * 4);
  }
  g.setAttribute("color", new BufferAttribute(colors, 4));
  return g;
}

function getBeams() {
  if (!beams.geometry) {
    const LEN = 10;
    // Apex at the lamp, opening forward along +z.
    const cone = (x: number) =>
      withAlpha(new ConeGeometry(2.4, LEN, 20, 1, true).translate(0, -LEN / 2, 0).rotateX(-Math.PI / 2).translate(x, 0.78, 2.1), (_x, _y, z) =>
        0.9 * (1 - Math.min(1, (z - 2.1) / LEN)) ** 1.5,
      );
    const pool = withAlpha(new CircleGeometry(1, 28).rotateX(-Math.PI / 2).scale(2.3, 1, 4.6).translate(0, 0.05, 7.5), (x, _y, z) =>
      Math.abs(x) < 1e-4 && Math.abs(z - 7.5) < 1e-4 ? 1 : 0,
    );
    beams.geometry = mergeGeometries([cone(0.68), cone(-0.68), pool]);
    beams.material = new MeshBasicMaterial({
      vertexColors: true,
      transparent: true,
      opacity: 0,
      blending: AdditiveBlending,
      depthWrite: false,
      side: DoubleSide,
      toneMapped: false,
    });
  }
  return beams as { geometry: BufferGeometry; material: MeshBasicMaterial; level: number };
}

const dummy = new Object3D();
const beamPos = new Vector3();
dummy.rotation.order = "YXZ"; // steer about Y, then spin about the axle

/** Rendering only: reads the controller each frame for wheels, lights and body lean. */
export function VehicleModel({ color, controller }: { color: string; controller: VehicleVisualState | null }) {
  const g = useMemo(() => {
    const s = getShared();
    return { ...s, bodyGeo: s.body(color) };
  }, [color]);
  // Per-car materials only for the overlays whose brightness changes.
  const overlays = useMemo(
    () => ({
      brake: new MeshBasicMaterial({ color: BRAKE_GLOW, toneMapped: false }),
      reverse: new MeshBasicMaterial({ color: REVERSE_GLOW, toneMapped: false }),
    }),
    [],
  );
  useEffect(() => () => Object.values(overlays).forEach((m) => m.dispose()), [overlays]);

  const world = useGameWorld();
  const beam = useMemo(getBeams, []);
  const beamMesh = useRef<Mesh>(null);
  const camera = useThree((s) => s.camera);
  const lean = useRef<Group>(null);
  const wheels = useRef<InstancedMesh>(null);
  const brake = useRef<Mesh>(null);
  const reverse = useRef<Mesh>(null);
  const visual = useRef({ roll: 0, pitch: 0, brake: 0, lastSpeed: 0, lastSpin: NaN, lastSteer: NaN });

  useFrame((_, delta) => {
    // Headlight beams follow the streetlights (dusk → dawn).
    const lamps = world.time.state.lamps;
    if (beam.level !== lamps) {
      beam.level = lamps;
      beam.material.opacity = lamps * 0.12;
    }
    const bm = beamMesh.current;
    if (bm) bm.visible = lamps > 0.05 && bm.getWorldPosition(beamPos).distanceTo(camera.position) < BEAM_RANGE;
    if (!controller) return;
    const dt = Math.min(delta, 0.1);
    const v = visual.current;
    const speed = controller.speed;
    const accel = (speed - v.lastSpeed) / Math.max(dt, 1e-3);
    v.lastSpeed = speed;
    // Lean out of turns and dip under braking/acceleration (visual only).
    v.roll = damp(v.roll, controller.steerAngle * Math.min(Math.abs(speed) / 12, 1) * 0.09, 6, dt);
    // Nose dips under braking / lifts under throttle, plus the real slope
    // between the axles (mounting a kerb).
    const terrain = -Math.atan2(controller.slope, VEHICLE.wheelBase);
    v.pitch = damp(v.pitch, terrain + Math.max(-0.05, Math.min(0.05, accel * 0.004)), 8, dt);
    v.brake = damp(v.brake, controller.braking ? 1 : 0, 20, dt);
    lean.current?.rotation.set(v.pitch, 0, v.roll);

    if (brake.current) {
      brake.current.visible = v.brake > 0.05;
      overlays.brake.color.copy(BRAKE_GLOW).multiplyScalar(v.brake);
    }
    if (reverse.current) reverse.current.visible = controller.reversing;

    // Wheels: only rewrite the instance matrices when something changed.
    const mesh = wheels.current;
    if (mesh && (controller.wheelSpin !== v.lastSpin || controller.steerAngle !== v.lastSteer)) {
      v.lastSpin = controller.wheelSpin;
      v.lastSteer = controller.steerAngle;
      WHEELS.forEach(([x, z, front], i) => {
        dummy.position.set(x, VEHICLE.wheelRadius, z);
        dummy.rotation.set(controller.wheelSpin, front ? -controller.steerAngle : 0, 0);
        dummy.updateMatrix();
        mesh.setMatrixAt(i, dummy.matrix);
      });
      mesh.instanceMatrix.needsUpdate = true;
    }
  });

  return (
    <group>
      {/* Soft contact shadow (cars don't cast into the baked shadow map). */}
      <mesh rotation-x={-Math.PI / 2} position={[0, 0.02, 0]} renderOrder={1} material={g.shadow}>
        <planeGeometry args={[2.4, 4.8]} />
      </mesh>
      <group ref={lean}>
        <mesh geometry={g.bodyGeo} material={g.paint} receiveShadow />
        <mesh geometry={g.lights} material={g.lit} />
        <mesh ref={brake} geometry={g.brake} material={overlays.brake} visible={false} />
        <mesh ref={reverse} geometry={g.reverse} material={overlays.reverse} visible={false} />
      </group>
      <instancedMesh ref={wheels} args={[g.wheel, g.paint, 4]} receiveShadow frustumCulled={false} />
      <mesh ref={beamMesh} geometry={beam.geometry} material={beam.material} visible={false} frustumCulled={false} />
    </group>
  );
}
