import { useEffect, useMemo, useRef, type RefObject } from "react";
import { MeshBasicMaterial, MeshStandardMaterial, type BufferGeometry, type Group } from "three";
import { MeshBuilder, rgb, shade, type RGB } from "../../core/MeshBuilder";
import type { Pose } from "./PlayerAnimator";

// Original "courier" character, ~1.85 m, built from voxels. Faces local +z.
const C = {
  skin: rgb("#c98d66"),
  hair: rgb("#2a201b"),
  eye: rgb("#16181c"),
  jacket: rgb("#1f7f86"),
  jacketDark: rgb("#16575c"),
  accent: rgb("#ff8a3d"),
  pants: rgb("#2c3340"),
  shoe: rgb("#ecebe6"),
  sole: rgb("#2b2b2e"),
  pack: rgb("#e0a526"),
  packDark: rgb("#a87814"),
  glow: rgb("#22e3f0", 2.6),
};

type Box = [number, number, number, number, number, number, RGB];

function part(boxes: Box[]): BufferGeometry {
  const b = new MeshBuilder();
  for (const [x0, y0, z0, x1, y1, z1, color] of boxes) b.box(x0, y0, z0, x1, y1, z1, color);
  return b.build();
}

/** Each part is modelled around its joint pivot, so rotating the group bends the joint. */
function buildParts() {
  return {
    torso: part([
      [-0.22, 0, -0.13, 0.22, 0.12, 0.13, C.pants],
      [-0.24, 0.1, -0.14, 0.24, 0.6, 0.14, C.jacket],
      [-0.245, 0.36, -0.145, 0.245, 0.42, 0.145, C.accent],
      [-0.015, 0.12, 0.14, 0.015, 0.56, 0.148, C.jacketDark],
      [-0.15, 0.56, -0.11, 0.15, 0.65, 0.11, C.jacketDark],
      // Courier backpack.
      [-0.18, 0.18, -0.3, 0.18, 0.56, -0.14, C.pack],
      [-0.18, 0.48, -0.31, 0.18, 0.56, -0.14, C.packDark],
      [-0.24, 0.2, -0.05, -0.2, 0.56, 0.05, C.packDark],
      [0.2, 0.2, -0.05, 0.24, 0.56, 0.05, C.packDark],
    ]),
    head: part([
      [-0.06, 0, -0.06, 0.06, 0.05, 0.06, C.skin],
      [-0.16, 0.04, -0.15, 0.16, 0.36, 0.17, C.skin],
      [-0.17, 0.3, -0.17, 0.17, 0.41, 0.18, C.hair],
      [-0.17, 0.1, -0.17, 0.17, 0.31, -0.1, C.hair],
      [-0.17, 0.2, -0.1, -0.15, 0.31, 0.06, C.hair],
      [0.15, 0.2, -0.1, 0.17, 0.31, 0.06, C.hair],
      [-0.1, 0.19, 0.168, -0.045, 0.25, 0.176, C.eye],
      [0.045, 0.19, 0.168, 0.1, 0.25, 0.176, C.eye],
      [-0.05, 0.1, 0.168, 0.05, 0.12, 0.174, shade(C.skin, 0.7)],
    ]),
    upperArm: part([
      [-0.075, -0.3, -0.075, 0.075, 0.04, 0.075, C.jacket],
      [-0.08, -0.12, -0.08, 0.08, -0.06, 0.08, C.accent],
    ]),
    forearm: part([
      [-0.07, -0.25, -0.07, 0.07, 0, 0.07, C.jacket],
      [-0.075, -0.27, -0.075, 0.075, -0.22, 0.075, C.jacketDark],
      [-0.06, -0.37, -0.06, 0.06, -0.26, 0.06, C.skin],
    ]),
    thigh: part([[-0.095, -0.44, -0.1, 0.095, 0, 0.1, C.pants]]),
    shin: part([
      [-0.09, -0.36, -0.09, 0.09, 0, 0.09, C.pants],
      [-0.1, -0.44, -0.12, 0.1, -0.36, 0.17, C.shoe],
      [-0.105, -0.46, -0.125, 0.105, -0.43, 0.175, C.sole],
    ]),
    glow: part([[-0.13, 0.3, -0.315, 0.13, 0.34, -0.305, C.glow]]),
  };
}

export interface PlayerRig {
  root: Group | null;
  hips: Group | null;
  torso: Group | null;
  head: Group | null;
  armL: Group | null;
  armR: Group | null;
  elbowL: Group | null;
  elbowR: Group | null;
  legL: Group | null;
  legR: Group | null;
  kneeL: Group | null;
  kneeR: Group | null;
}

export const createRig = (): PlayerRig => ({
  root: null, hips: null, torso: null, head: null,
  armL: null, armR: null, elbowL: null, elbowR: null,
  legL: null, legR: null, kneeL: null, kneeR: null,
});

const HIP_HEIGHT = 0.9;

/** Writes a pose onto the rig. Rotation about +x swings a limb backwards, hence the negations. */
export function applyPose(rig: PlayerRig, pose: Pose, facing: number, visible: boolean) {
  if (!rig.root) return;
  rig.root.rotation.y = facing;
  rig.root.visible = visible;
  rig.hips!.position.y = HIP_HEIGHT + pose.bob;
  rig.torso!.rotation.x = pose.lean;
  rig.head!.rotation.x = pose.headPitch;
  rig.armL!.rotation.set(-pose.armL, 0, pose.spreadL);
  rig.armR!.rotation.set(-pose.armR, 0, -pose.spreadR);
  rig.elbowL!.rotation.x = -pose.elbowL;
  rig.elbowR!.rotation.x = -pose.elbowR;
  rig.legL!.rotation.x = -pose.legL;
  rig.legR!.rotation.x = -pose.legR;
  rig.kneeL!.rotation.x = pose.kneeL;
  rig.kneeR!.rotation.x = pose.kneeR;
}

/** Rendering only: the voxel character. Origin at the feet. */
export function PlayerModel({ rig }: { rig: RefObject<PlayerRig> }) {
  const parts = useMemo(buildParts, []);
  const body = useMemo(() => new MeshStandardMaterial({ vertexColors: true, roughness: 0.8 }), []);
  const glow = useMemo(() => new MeshBasicMaterial({ vertexColors: true, toneMapped: false }), []);
  const r = rig.current;
  const set = (key: keyof PlayerRig) => (g: Group | null) => {
    r[key] = g;
  };

  useEffect(
    () => () => {
      Object.values(parts).forEach((g) => g.dispose());
      body.dispose();
      glow.dispose();
    },
    [parts, body, glow],
  );

  // No castShadow: the shadow map is baked once, so a moving caster would leave a
  // frozen ghost behind. The player gets a BlobShadow instead.
  const mesh = (geometry: BufferGeometry) => <mesh geometry={geometry} material={body} receiveShadow />;

  return (
    <group ref={set("root")} name="player-model">
      <group ref={set("hips")} position={[0, HIP_HEIGHT, 0]}>
        <group ref={set("torso")}>
          {mesh(parts.torso)}
          <mesh geometry={parts.glow} material={glow} />
          <group ref={set("head")} position={[0, 0.62, 0.01]}>
            {mesh(parts.head)}
          </group>
          {(["L", "R"] as const).map((side) => (
            <group key={side} ref={set(`arm${side}`)} position={[side === "L" ? 0.315 : -0.315, 0.55, 0]}>
              {mesh(parts.upperArm)}
              <group ref={set(`elbow${side}`)} position={[0, -0.3, 0]}>
                {mesh(parts.forearm)}
              </group>
            </group>
          ))}
        </group>
        {(["L", "R"] as const).map((side) => (
          <group key={side} ref={set(`leg${side}`)} position={[side === "L" ? 0.11 : -0.11, 0, 0]}>
            {mesh(parts.thigh)}
            <group ref={set(`knee${side}`)} position={[0, -0.44, 0]}>
              {mesh(parts.shin)}
            </group>
          </group>
        ))}
      </group>
    </group>
  );
}

/** Convenience for owners: a stable rig ref. */
export function useRig() {
  return useRef<PlayerRig>(createRig());
}
