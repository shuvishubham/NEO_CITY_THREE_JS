import { useEffect } from "react";
import { Stats } from "@react-three/drei";
import { useThree } from "@react-three/fiber";
import { exposeDebug } from "./registry";

// Dev-only FPS / frame-time overlay. (r3f-perf was dropped: its published
// source maps crash the Turbopack dev server in Next 16.4.)
export function DebugPerf() {
  if (process.env.NODE_ENV !== "development") return null;
  return (
    <>
      {/* Top-centre, clear of the HUD cards in the corners. */}
      <Stats className="!left-1/2 !-translate-x-1/2" />
      <DebugHandle />
    </>
  );
}

/** Exposes the renderer as `window.__NEO__` in development for inspection and automated checks. */
function DebugHandle() {
  const gl = useThree((s) => s.gl);
  const scene = useThree((s) => s.scene);
  const camera = useThree((s) => s.camera);
  useEffect(() => {
    const cleanups = [exposeDebug("gl", gl), exposeDebug("scene", scene), exposeDebug("camera", camera)];
    return () => cleanups.forEach((c) => c());
  }, [gl, scene, camera]);
  return null;
}
