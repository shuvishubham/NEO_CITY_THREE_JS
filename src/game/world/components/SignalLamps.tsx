import { useEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import { Color, Euler, Matrix4, MeshBasicMaterial, Quaternion, Vector3, type InstancedMesh } from "three";
import { MeshBuilder, rgb } from "../../core/MeshBuilder";
import { SIGNAL_LAMP } from "../city/props";
import type { SignalLight } from "../city/context";
import { useGameWorld } from "../GameWorld";

const toColor = ([r, g, b]: readonly number[]) => new Color(r, g, b);
const COLORS = { red: toColor(rgb("#ff3b30", 2.6)), amber: toColor(rgb("#ffb020", 2.4)), green: toColor(rgb("#3bff8a", 2.4)) };
const m = new Matrix4();
const q = new Quaternion();
const e = new Euler();
const p = new Vector3();
const s = new Vector3(0.6, 0.24, 0.24);

/** The lit lamp in every signal head, following the shared signal cycle. */
export function SignalLamps({ signals }: { signals: SignalLight[] }) {
  const world = useGameWorld();
  const mesh = useRef<InstancedMesh>(null);
  const seen = useRef(-1);
  const geometry = useMemo(() => {
    const b = new MeshBuilder();
    b.box(-0.5, -0.5, -0.5, 0.5, 0.5, 0.5, [1, 1, 1]);
    return b.build();
  }, []);
  const material = useMemo(() => new MeshBasicMaterial({ vertexColors: true, toneMapped: false }), []);
  useEffect(() => () => (geometry.dispose(), material.dispose()), [geometry, material]);

  // Only touches the 100-odd instances when a light actually changes.
  useFrame(() => {
    const inst = mesh.current;
    if (!inst || world.signals.version === seen.current) return;
    seen.current = world.signals.version;
    signals.forEach((sig, i) => {
      const state = world.signals.state(sig.axis);
      p.set(
        sig.x + Math.sin(sig.rotY) * SIGNAL_LAMP.along,
        sig.y + SIGNAL_LAMP[state],
        sig.z + Math.cos(sig.rotY) * SIGNAL_LAMP.along,
      );
      m.compose(p, q.setFromEuler(e.set(0, sig.rotY, 0)), s);
      inst.setMatrixAt(i, m);
      inst.setColorAt(i, COLORS[state]);
    });
    inst.instanceMatrix.needsUpdate = true;
    if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
    inst.computeBoundingSphere();
  });

  return <instancedMesh ref={mesh} args={[geometry, material, signals.length]} />;
}
