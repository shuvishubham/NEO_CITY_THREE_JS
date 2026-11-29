import { useEffect, useMemo } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import type { MeshBasicMaterial } from "three";
import { useRapier } from "@react-three/rapier";
import { PROP_GROUPS, SOLID_GROUPS } from "../../physics/groups";
import { InstancedSet } from "../../render/InstancedSet";
import { createCityMaterials } from "../../render/materials";
import { invalidateShadows } from "../../render/shadows";
import { CITY, CITY_SIZE } from "../city/config";
import type { Collider } from "../city/context";
import { generateCity } from "../city/generateCity";
import { SignalLamps } from "./SignalLamps";
import { useGameWorld } from "../GameWorld";

export function City({ seed }: { seed?: number }) {
  const city = useMemo(() => generateCity(seed), [seed]);
  const { materials, uniforms } = useMemo(createCityMaterials, []);
  const world = useGameWorld();
  const gl = useThree((s) => s.gl);

  useEffect(() => {
    if (process.env.NODE_ENV === "development") console.info("[NEO CITY] city", city.stats);
    // Casters just mounted: bake them into the (static) shadow map.
    invalidateShadows(gl);
    return city.dispose;
  }, [city, gl]);

  useEffect(() => () => Object.values(materials).forEach((m) => m.dispose()), [materials]);

  useStaticColliders(city.colliders);

  // Time of day → windows, streetlamps and their light pools; wind time.
  useFrame((state) => {
    const d = world.time.state;
    uniforms.uTime.value = state.clock.elapsedTime;
    (materials.lit as MeshBasicMaterial).color.setScalar(d.windows);
    (materials.lamp as MeshBasicMaterial).color.setScalar(0.18 + d.lamps * 1.25);
    const pool = materials.pool as MeshBasicMaterial;
    pool.opacity = d.lamps * d.night * 0.3;
    pool.visible = d.lamps > 0.02; // not drawn at all by day
  });

  return (
    <group name="city">
      {city.meshes.map((m) => (
        <mesh
          key={m.key}
          name={m.key}
          geometry={m.geometry}
          material={materials[m.material]}
          castShadow={m.castShadow}
          receiveShadow={m.receiveShadow}
        />
      ))}
      {city.instances.map((s) => (
        <InstancedSet
          key={s.key}
          geometry={s.geometry}
          material={materials[s.material]}
          data={s.data}
          castShadow={s.castShadow}
          receiveShadow={s.receiveShadow}
        />
      ))}
      <SignalLamps signals={city.signals} />
    </group>
  );
}

/** Walkable half-extent of the world: city, outer sidewalk and green belt. */
const WORLD_HALF = CITY_SIZE / 2 + CITY.sidewalk + CITY.outskirts;
/**
 * Largest collider half-extent we create. Rapier's shape casts lose precision
 * against huge boxes: with a single 3 km ground slab the character controller
 * sank ~10 cm into the ground on hard landings. Big boxes are tiled instead.
 */
const MAX_HALF = 25;

/**
 * All static collision on one fixed body, created imperatively: ~1k
 * colliders as React components would mean ~1k components and effects.
 */
function useStaticColliders(colliders: Collider[]) {
  const { world, rapier } = useRapier();

  useEffect(() => {
    const body = world.createRigidBody(rapier.RigidBodyDesc.fixed());
    const add = (c: Collider) => {
      for (const t of tile(c)) {
        const desc = rapier.ColliderDesc.cuboid(t.half[0], t.half[1], t.half[2])
          .setTranslation(t.center[0], t.center[1], t.center[2])
          .setCollisionGroups(t.prop ? PROP_GROUPS : SOLID_GROUPS);
        world.createCollider(desc, body);
      }
    };

    // Ground slab (1 m thick) under the whole walkable area, plus boundary walls.
    const g = WORLD_HALF + 10;
    add({ center: [0, -0.5, 0], half: [g, 0.5, g] });
    for (const [x, z, hx, hz] of [
      [0, -WORLD_HALF - 0.5, g, 0.5],
      [0, WORLD_HALF + 0.5, g, 0.5],
      [-WORLD_HALF - 0.5, 0, 0.5, g],
      [WORLD_HALF + 0.5, 0, 0.5, g],
    ]) {
      add({ center: [x, 10, z], half: [hx, 10, hz] });
    }
    colliders.forEach(add);

    return () => {
      // Removing the body removes its colliders too.
      if (world.getRigidBody(body.handle)) world.removeRigidBody(body);
    };
  }, [world, rapier, colliders]);
}

/** Split a box into a grid of boxes no larger than MAX_HALF on x/z. */
function tile(c: Collider): Collider[] {
  const nx = Math.ceil(c.half[0] / MAX_HALF);
  const nz = Math.ceil(c.half[2] / MAX_HALF);
  if (nx === 1 && nz === 1) return [c];
  const hx = c.half[0] / nx;
  const hz = c.half[2] / nz;
  const out: Collider[] = [];
  for (let i = 0; i < nx; i++) {
    for (let k = 0; k < nz; k++) {
      out.push({
        center: [c.center[0] - c.half[0] + hx * (2 * i + 1), c.center[1], c.center[2] - c.half[2] + hz * (2 * k + 1)],
        half: [hx, c.half[1], hz],
        prop: c.prop,
      });
    }
  }
  return out;
}
