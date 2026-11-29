import { useEffect, useMemo, useRef, useState } from "react";
import { useFrame } from "@react-three/fiber";
import {
  AdditiveBlending,
  BoxGeometry,
  Color,
  CylinderGeometry,
  DoubleSide,
  MeshBasicMaterial,
  MeshStandardMaterial,
  OctahedronGeometry,
  RingGeometry,
  type Group,
} from "three";
import { MeshBuilder, rgb } from "../core/MeshBuilder";
import type { MissionManager } from "./MissionManager";

type MarkerKind = "start" | "package" | "dropoff" | "gate" | "gateNext" | "shard";

interface MarkerSpec {
  key: string;
  kind: MarkerKind;
  x: number;
  y: number;
  z: number;
  heading: number;
  color: string;
}

const COLORS = { package: "#ffb03b", dropoff: "#ffb03b", gate: "#22e3f0", shard: "#ff4fb4" };

function specsFor(manager: MissionManager): MarkerSpec[] {
  const r = manager.active;
  if (!r) {
    return manager.startMarkers.map((d) => ({
      key: `start-${d.id}`,
      kind: "start" as const,
      x: d.start.x,
      y: d.start.y,
      z: d.start.z,
      heading: d.start.heading,
      color: d.color,
    }));
  }
  const obj = r.objectives[r.index];
  if (!obj) return [];
  if (obj.kind === "collect") {
    return obj.items
      .map((it, i) => ({ it, i }))
      .filter(({ it }) => !it.taken)
      .map(({ it, i }) => ({ key: `shard-${i}`, kind: "shard" as const, x: it.x, y: it.y, z: it.z, heading: 0, color: COLORS.shard }));
  }
  const out: MarkerSpec[] = [];
  if (obj.marker === "checkpoint") {
    out.push({ key: `gate-${r.index}`, kind: "gate", x: obj.x, y: obj.y, z: obj.z, heading: obj.heading ?? 0, color: COLORS.gate });
    const next = r.objectives[r.index + 1];
    if (next?.kind === "reach") {
      out.push({ key: `gate-${r.index + 1}`, kind: "gateNext", x: next.x, y: next.y, z: next.z, heading: next.heading ?? 0, color: COLORS.gate });
    }
  } else {
    out.push({ key: `${obj.marker}-${r.index}`, kind: obj.marker, x: obj.x, y: obj.y, z: obj.z, heading: 0, color: COLORS[obj.marker] });
  }
  return out;
}

/** World markers for mission starts and the current objective. */
export function MissionMarkers({ manager }: { manager: MissionManager }) {
  const [specs, setSpecs] = useState<MarkerSpec[]>(() => specsFor(manager));
  const seen = useRef(manager.version);
  const groups = useRef(new Map<string, Group>());
  const t = useRef(0);

  // Shared geometry; one additive material per colour.
  const geo = useMemo(
    () => ({
      // Tall open cylinder with its base on the ground: readable from far away.
      beam: new CylinderGeometry(1, 1, 120, 16, 1, true).translate(0, 60, 0),
      ring: new RingGeometry(0.82, 1, 48).rotateX(-Math.PI / 2),
      box: new BoxGeometry(1, 1, 1),
      shard: new OctahedronGeometry(0.55),
      pkg: (() => {
        // Cardboard box with tape, as vertex colours: shares the city's
        // already-compiled shader program, so it pops in without a hitch.
        const b = new MeshBuilder();
        b.box(-0.4, 0.6, -0.4, 0.4, 1.2, 0.4, rgb("#b98a52"));
        b.box(-0.41, 1.12, -0.06, 0.41, 1.21, 0.06, rgb("#e8d9b0"));
        b.box(-0.06, 0.6, -0.41, 0.06, 1.21, 0.41, rgb("#e8d9b0"));
        return b.build();
      })(),
    }),
    [],
  );
  const pkgMaterial = useMemo(() => new MeshStandardMaterial({ vertexColors: true, roughness: 0.88, metalness: 0 }), []);
  useEffect(() => () => pkgMaterial.dispose(), [pkgMaterial]);
  const materials = useRef(new Map<string, { beam: MeshBasicMaterial; solid: MeshBasicMaterial; ring: MeshBasicMaterial }>());
  const mat = (color: string) => {
    let m = materials.current.get(color);
    if (!m) {
      const c = new Color(color);
      m = {
        beam: new MeshBasicMaterial({ color: c, transparent: true, opacity: 0.16, blending: AdditiveBlending, depthWrite: false, side: DoubleSide, fog: false }),
        solid: new MeshBasicMaterial({ color: c.clone().multiplyScalar(2.2), toneMapped: false }),
        ring: new MeshBasicMaterial({ color: c.clone().multiplyScalar(2), transparent: true, opacity: 0.85, depthWrite: false, toneMapped: false, side: DoubleSide }),
      };
      materials.current.set(color, m);
    }
    return m;
  };
  useEffect(
    () => () => {
      Object.values(geo).forEach((g) => g.dispose());
      materials.current.forEach((m) => Object.values(m).forEach((x) => x.dispose()));
    },
    [geo],
  );

  useFrame((_, delta) => {
    if (manager.version !== seen.current) {
      seen.current = manager.version;
      setSpecs(specsFor(manager));
    }
    t.current += delta;
    const time = t.current;
    groups.current.forEach((g, key) => {
      const spin = g.getObjectByName("spin");
      if (spin) {
        spin.rotation.y = time * 1.6;
        spin.position.y = Math.sin(time * 2.2 + key.length) * 0.15;
      }
      const pulse = g.getObjectByName("pulse");
      if (pulse) pulse.scale.setScalar(1 + Math.sin(time * 3) * 0.06);
    });
  });

  const register = (key: string) => (g: Group | null) => {
    if (g) groups.current.set(key, g);
    else groups.current.delete(key);
  };

  return (
    <group name="mission-markers">
      {specs.map((s) => {
        const m = mat(s.color);
        return (
          <group key={s.key} ref={register(s.key)} position={[s.x, s.y + 0.03, s.z]}>
            {s.kind === "start" && (
              <>
                <mesh geometry={geo.beam} material={m.beam} scale={[1.4, 1, 1.4]} />
                <mesh name="pulse" geometry={geo.ring} material={m.ring} scale={2.6} />
                <group name="spin" position={[0, 0, 0]}>
                  <mesh geometry={geo.box} material={m.solid} position={[0, 2.4, 0]} scale={[0.7, 0.7, 0.7]} rotation={[0.6, 0, 0.6]} />
                </group>
              </>
            )}
            {s.kind === "package" && (
              <>
                <mesh geometry={geo.beam} material={m.beam} scale={[0.9, 1, 0.9]} />
                <mesh name="pulse" geometry={geo.ring} material={m.ring} scale={2.2} />
                <group name="spin">
                  <mesh geometry={geo.pkg} material={pkgMaterial} />
                </group>
              </>
            )}
            {s.kind === "dropoff" && (
              <>
                <mesh geometry={geo.beam} material={m.beam} scale={[3.5, 1, 3.5]} />
                <mesh name="pulse" geometry={geo.ring} material={m.ring} scale={3.5} />
              </>
            )}
            {(s.kind === "gate" || s.kind === "gateNext") && (
              <group rotation={[0, s.heading, 0]}>
                {s.kind === "gate" && <mesh geometry={geo.beam} material={m.beam} scale={[0.6, 1, 0.6]} />}
                {/* Voxel gate spanning the road, facing the direction of travel. */}
                {[
                  [-6.2, 3, 0, 0.5, 6, 0.5],
                  [6.2, 3, 0, 0.5, 6, 0.5],
                  [0, 6.2, 0, 12.9, 0.5, 0.5],
                ].map(([x, y, z, sx, sy, sz], i) => (
                  <mesh key={i} geometry={geo.box} material={s.kind === "gate" ? m.solid : m.beam} position={[x, y, z]} scale={[sx, sy, sz]} />
                ))}
              </group>
            )}
            {s.kind === "shard" && (
              <>
                <mesh geometry={geo.beam} material={m.beam} scale={[0.5, 1, 0.5]} />
                <group name="spin">
                  <mesh geometry={geo.shard} material={m.solid} scale={[1, 1.5, 1]} />
                </group>
              </>
            )}
          </group>
        );
      })}
    </group>
  );
}
