import { forwardRef, useEffect, useMemo } from "react";
import { CanvasTexture, MeshBasicMaterial, type Mesh } from "three";

/**
 * Soft contact shadow under the player. The city's shadow map is baked once
 * (static), so dynamic objects get this cheap decal instead of re-rendering
 * the whole shadow pass every frame. Positioned by the owner each frame.
 */
export const BlobShadow = forwardRef<Mesh>(function BlobShadow(_, ref) {
  const material = useMemo(() => {
    const size = 64;
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = size;
    const g = canvas.getContext("2d")!;
    const grad = g.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
    grad.addColorStop(0, "rgba(0,0,0,0.55)");
    grad.addColorStop(0.6, "rgba(0,0,0,0.25)");
    grad.addColorStop(1, "rgba(0,0,0,0)");
    g.fillStyle = grad;
    g.fillRect(0, 0, size, size);
    return new MeshBasicMaterial({
      map: new CanvasTexture(canvas),
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -4,
    });
  }, []);

  useEffect(
    () => () => {
      material.map?.dispose();
      material.dispose();
    },
    [material],
  );

  return (
    <mesh ref={ref} rotation-x={-Math.PI / 2} material={material} renderOrder={1}>
      <planeGeometry args={[1.2, 1.2]} />
    </mesh>
  );
});
