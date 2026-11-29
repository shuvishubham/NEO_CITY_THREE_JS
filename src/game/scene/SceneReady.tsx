import { useEffect } from "react";
import { useGameStore } from "../stores/GameStoreProvider";

/**
 * Mounts only after everything above it in the same Suspense boundary has
 * resolved (Rapier WASM, assets). Readiness follows this component's own
 * lifecycle, so it stays correct across Strict Mode double effects and
 * <Activity> hide/show when navigating away from /play and back.
 */
export function SceneReady() {
  const setReady = useGameStore((s) => s.setReady);
  const setLoading = useGameStore((s) => s.setLoading);

  useEffect(() => {
    setReady();
    return setLoading;
  }, [setReady, setLoading]);

  return null;
}
