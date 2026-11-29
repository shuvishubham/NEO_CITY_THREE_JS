"use client";

import { Canvas } from "@react-three/fiber";
import { AdaptiveEvents, PerformanceMonitor } from "@react-three/drei";
import { RENDER, SCENE } from "./config";
import { useGameStore } from "./stores/GameStoreProvider";
import { Scene } from "./scene/Scene";
import { DebugPerf } from "./debug/DebugPerf";

/** The single WebGL surface for the game. Fills its (positioned) parent. */
export function GameCanvas() {
  const dpr = useGameStore((s) => s.dpr);
  const setDpr = useGameStore((s) => s.setDpr);
  const setError = useGameStore((s) => s.setError);
  const setQuality = useGameStore((s) => s.setQuality);
  const setCanvas = useGameStore((s) => s.setCanvas);
  const maxDpr = useGameStore((s) => s.settings.maxDpr);
  const autoQuality = useGameStore((s) => s.settings.quality === "auto");
  const minDpr = Math.min(RENDER.minDpr, maxDpr);

  return (
    <Canvas
      className="!absolute inset-0 touch-none"
      // three r187 removed PCFSoftShadowMap (R3F's `shadows` default); use PCF explicitly.
      shadows="percentage"
      dpr={Math.min(dpr, maxDpr)}
      camera={{
        position: SCENE.cameraStart,
        fov: RENDER.fov,
        near: RENDER.near,
        far: RENDER.far,
      }}
      // MSAA happens in the post-processing composer; native AA would be wasted.
      gl={{ antialias: false, powerPreference: "high-performance", stencil: false }}
      onCreated={({ gl }) => {
        setCanvas(gl.domElement);
        gl.domElement.addEventListener("webglcontextlost", (event) => {
          event.preventDefault();
          setError("The graphics context was lost. This can happen when the GPU is under memory pressure.");
        });
      }}
    >
      {/* Scale resolution with measured frame rate to stay responsive on weaker GPUs. */}
      <PerformanceMonitor
        onChange={({ factor }) =>
          setDpr(Math.round((minDpr + (maxDpr - minDpr) * factor) * 10) / 10)
        }
        onFallback={() => {
          setDpr(minDpr);
          // Only downgrade automatically if the player hasn't picked a tier.
          if (autoQuality) setQuality("low");
        }}
      />
      <AdaptiveEvents />
      <Scene />
      <DebugPerf />
    </Canvas>
  );
}
