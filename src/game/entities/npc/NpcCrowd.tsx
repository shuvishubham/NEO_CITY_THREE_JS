import { useEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import { useBeforePhysicsStep, useRapier } from "@react-three/rapier";
import {
  CanvasTexture,
  Color,
  Euler,
  Matrix4,
  MeshBasicMaterial,
  MeshStandardMaterial,
  Quaternion,
  Vector3,
  type BufferGeometry,
  type InstancedMesh,
} from "three";
import { exposeDebug } from "../../debug/registry";
import { MeshBuilder, type RGB } from "../../core/MeshBuilder";
import { useGameStore } from "../../stores/GameStoreProvider";
import { CITY } from "../../world/city/config";
import { generateLayout } from "../../world/city/layout";
import { buildSidewalkGraph } from "../../world/city/navigation";
import { useGameWorld } from "../../world/GameWorld";
import { NpcManager } from "./NpcManager";

// Pedestrian parts are greyscale and tinted per instance (skin, hair, shirt,
// pants), so the whole crowd is 7 draw calls whatever its size.
const W: RGB = [1, 1, 1];
const DARK: RGB = [0.12, 0.12, 0.12];
const MID: RGB = [0.45, 0.45, 0.45];
type Box = [number, number, number, number, number, number, RGB];

function part(boxes: Box[]): BufferGeometry {
  const b = new MeshBuilder();
  for (const [x0, y0, z0, x1, y1, z1, c] of boxes) b.box(x0, y0, z0, x1, y1, z1, c);
  return b.build();
}

function buildParts() {
  return {
    torso: part([
      [-0.2, 0, -0.12, 0.2, 0.1, 0.12, MID],
      [-0.22, 0.08, -0.13, 0.22, 0.6, 0.13, W],
    ]),
    head: part([
      [-0.06, 0, -0.06, 0.06, 0.05, 0.06, W],
      [-0.15, 0.04, -0.14, 0.15, 0.34, 0.16, W],
      [-0.09, 0.18, 0.158, -0.04, 0.23, 0.166, DARK],
      [0.04, 0.18, 0.158, 0.09, 0.23, 0.166, DARK],
    ]),
    hair: part([
      [-0.16, 0.28, -0.16, 0.16, 0.38, 0.17, W],
      [-0.16, 0.1, -0.16, 0.16, 0.29, -0.09, W],
    ]),
    arm: part([[-0.07, -0.52, -0.07, 0.07, 0.04, 0.07, W]]),
    hand: part([[-0.06, -0.63, -0.06, 0.06, -0.51, 0.06, W]]),
    leg: part([
      [-0.09, -0.78, -0.1, 0.09, 0, 0.1, W],
      [-0.1, -0.9, -0.12, 0.1, -0.78, 0.16, DARK],
    ]),
  };
}

type PartKey = keyof ReturnType<typeof buildParts>;
/** Instances per pedestrian for each part. */
const PER: Record<PartKey, number> = { torso: 1, head: 1, hair: 1, arm: 2, hand: 2, leg: 2 };

const ZERO = new Matrix4().makeScale(0, 0, 0);
const root = new Matrix4();
const hip = new Matrix4();
const torso = new Matrix4();
const tmp = new Matrix4();
const out = new Matrix4();
const pos = new Vector3();
const quat = new Quaternion();
const scl = new Vector3();
const euler = new Euler();
const UP = new Vector3(0, 1, 0);
const FLAT = new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), -Math.PI / 2);
const color = new Color();

/** out = parent · T(x,y,z) · R(rx,ry,rz) */
function child(parent: Matrix4, x: number, y: number, z: number, rx: number, ry: number, rz: number, target: Matrix4) {
  tmp.makeRotationFromEuler(euler.set(rx, ry, rz));
  tmp.setPosition(x, y, z);
  return target.multiplyMatrices(parent, tmp);
}

/** The pedestrian crowd: logic manager + instanced rendering. */
export function NpcCrowd() {
  const world = useGameWorld();
  const physics = useRapier();
  const quality = useGameStore((s) => s.quality);
  const manager = useMemo(
    () => new NpcManager(world, buildSidewalkGraph(generateLayout(CITY.seed)), quality === "low" ? 20 : 40, CITY.seed),
    [world], // pool size is fixed for the session
  );
  const parts = useMemo(buildParts, []);
  const material = useMemo(() => new MeshStandardMaterial({ vertexColors: true, roughness: 0.85 }), []);
  const shadowMat = useMemo(() => {
    const c = document.createElement("canvas");
    c.width = c.height = 32;
    const g = c.getContext("2d")!;
    const grad = g.createRadialGradient(16, 16, 0, 16, 16, 16);
    grad.addColorStop(0, "rgba(0,0,0,0.5)");
    grad.addColorStop(1, "rgba(0,0,0,0)");
    g.fillStyle = grad;
    g.fillRect(0, 0, 32, 32);
    return new MeshBasicMaterial({ map: new CanvasTexture(c), transparent: true, depthWrite: false });
  }, []);
  const meshes = useRef<Partial<Record<PartKey | "shadow", InstancedMesh>>>({});
  const n = manager.npcs.length;

  useEffect(() => {
    world.npcs = manager;
    const removeBodies = manager.createBodies(physics);
    const undebug = exposeDebug("npcs", manager);
    return () => {
      undebug();
      removeBodies();
      if (world.npcs === manager) world.npcs = null;
    };
  }, [world, manager, physics]);

  useEffect(
    () => () => {
      Object.values(parts).forEach((g) => g.dispose());
      material.dispose();
      shadowMat.map?.dispose();
      shadowMat.dispose();
    },
    [parts, material, shadowMat],
  );

  // Per-instance colours never change: set them once.
  useEffect(() => {
    const m = meshes.current;
    for (const npc of manager.npcs) {
      const id = npc.identity;
      const tint: Record<PartKey, string> = { torso: id.shirt, head: id.skin, hair: id.hair, arm: id.shirt, hand: id.skin, leg: id.pants };
      for (const key of Object.keys(PER) as PartKey[]) {
        for (let k = 0; k < PER[key]; k++) m[key]?.setColorAt(npc.id * PER[key] + k, color.set(tint[key]));
      }
    }
    for (const key of Object.keys(PER) as PartKey[]) if (m[key]?.instanceColor) m[key]!.instanceColor!.needsUpdate = true;
  }, [manager]);

  useBeforePhysicsStep((w) => manager.step(w.timestep));

  useFrame((_, delta) => {
    const dt = Math.min(delta, 0.1);
    const m = meshes.current;
    if (!m.torso) return;
    for (const npc of manager.npcs) {
      const i = npc.id;
      if (!npc.active) {
        for (const key of Object.keys(PER) as PartKey[]) for (let k = 0; k < PER[key]; k++) m[key]!.setMatrixAt(i * PER[key] + k, ZERO);
        m.shadow!.setMatrixAt(i, ZERO);
        continue;
      }
      // Animate only nearby pedestrians; distant ones keep their last pose.
      if (npc.near) {
        npc.animator.update(dt, {
          locomotion: npc.speed > 0.25 ? "walk" : "idle",
          horizontalSpeed: npc.speed,
          verticalSpeed: 0,
        });
      }
      const p = npc.animator.pose;
      const s = npc.identity.scale;
      root.compose(pos.set(npc.x, npc.y, npc.z), quat.setFromAxisAngle(UP, npc.yaw), scl.set(s, s, s));
      child(root, 0, 0.9 + p.bob, 0, 0, 0, 0, hip);
      child(hip, 0, 0, 0, p.lean, 0, 0, torso);
      m.torso.setMatrixAt(i, torso);
      child(torso, 0, 0.62, 0.01, p.headPitch, 0, 0, out);
      m.head!.setMatrixAt(i, out);
      m.hair!.setMatrixAt(i, out);
      child(torso, 0.29, 0.55, 0, -p.armL, 0, p.spreadL, out);
      m.arm!.setMatrixAt(i * 2, out);
      m.hand!.setMatrixAt(i * 2, out);
      child(torso, -0.29, 0.55, 0, -p.armR, 0, -p.spreadR, out);
      m.arm!.setMatrixAt(i * 2 + 1, out);
      m.hand!.setMatrixAt(i * 2 + 1, out);
      child(hip, 0.1, 0, 0, -p.legL, 0, 0, out);
      m.leg!.setMatrixAt(i * 2, out);
      child(hip, -0.1, 0, 0, -p.legR, 0, 0, out);
      m.leg!.setMatrixAt(i * 2 + 1, out);
      out.compose(pos.set(npc.x, npc.y + 0.03, npc.z), FLAT, scl.set(1.1, 1.1, 1.1));
      m.shadow!.setMatrixAt(i, out);
    }
    for (const mesh of Object.values(m)) mesh!.instanceMatrix.needsUpdate = true;
  });

  const set = (key: PartKey | "shadow") => (el: InstancedMesh | null) => {
    if (el) meshes.current[key] = el;
  };

  return (
    <group name="npc-crowd">
      {(Object.keys(PER) as PartKey[]).map((key) => (
        <instancedMesh
          key={key}
          ref={set(key)}
          args={[parts[key], material, n * PER[key]]}
          receiveShadow
          // Instances span the whole city; per-instance culling isn't worth it.
          frustumCulled={false}
        />
      ))}
      <instancedMesh ref={set("shadow")} args={[undefined, shadowMat, n]} frustumCulled={false} renderOrder={1}>
        <planeGeometry args={[1, 1]} />
      </instancedMesh>
    </group>
  );
}
