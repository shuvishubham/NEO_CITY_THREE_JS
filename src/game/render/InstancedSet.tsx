import { useLayoutEffect, useRef } from "react";
import { InstancedBufferAttribute, type BufferGeometry, type InstancedMesh, type Material } from "three";
import type { InstanceData } from "../core/InstanceBuffer";

/** One InstancedMesh (= one draw call) for every copy of a prop. */
export function InstancedSet({
  geometry,
  material,
  data,
  castShadow,
  receiveShadow,
}: {
  geometry: BufferGeometry;
  material: Material;
  data: InstanceData;
  castShadow?: boolean;
  receiveShadow?: boolean;
}) {
  const ref = useRef<InstancedMesh>(null);

  useLayoutEffect(() => {
    const mesh = ref.current;
    if (!mesh) return;
    mesh.instanceMatrix.array.set(data.matrices);
    mesh.instanceMatrix.needsUpdate = true;
    mesh.instanceColor = new InstancedBufferAttribute(data.colors, 3);
    // Without this, culling uses the single prop's bounds and the whole set
    // pops out of view as soon as the origin leaves the frustum.
    mesh.computeBoundingSphere();
  }, [data]);

  return (
    <instancedMesh
      ref={ref}
      args={[geometry, material, data.count]}
      castShadow={castShadow}
      receiveShadow={receiveShadow}
    />
  );
}
