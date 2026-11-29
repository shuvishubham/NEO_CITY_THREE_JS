"use client";

// Client-only entry point. Loaded via next/dynamic with ssr:false from
// GameLoader, so browser APIs are safe to touch during render here.

import { useState } from "react";
import { isWebGL2Available } from "./core/webgl";
import { GameStoreProvider, useGameStore } from "./stores/GameStoreProvider";
import { GameCanvas } from "./GameCanvas";
import { GameErrorBoundary } from "./ui/GameErrorBoundary";
import { LoadingScreen } from "./ui/LoadingScreen";
import { ErrorScreen } from "./ui/ErrorScreen";
import { Hud } from "./ui/Hud";
import { MainMenu } from "./ui/menus/MainMenu";
import { PauseMenu } from "./ui/menus/PauseMenu";

export default function GameRoot() {
  const [webgl2] = useState(isWebGL2Available);

  if (!webgl2) {
    return (
      <ErrorScreen
        title="WebGL 2 is not available"
        message="NEO CITY needs a browser with WebGL 2 and hardware acceleration enabled."
      />
    );
  }

  return (
    <GameStoreProvider>
      <GameShell />
    </GameStoreProvider>
  );
}

function GameShell() {
  // Bumping the key remounts the canvas (fresh WebGL context + physics world).
  const [mountKey, setMountKey] = useState(0);
  const status = useGameStore((s) => s.status);
  const errorMessage = useGameStore((s) => s.errorMessage);
  const paused = useGameStore((s) => s.paused);
  const started = useGameStore((s) => s.started);
  const reset = useGameStore((s) => s.reset);

  const restart = () => {
    reset();
    setMountKey((k) => k + 1);
  };

  return (
    <GameErrorBoundary onReset={restart}>
      <GameCanvas key={mountKey} />
      {status === "loading" && <LoadingScreen label="Building the city" />}
      {status === "ready" && (!started ? <MainMenu /> : paused ? <PauseMenu /> : <Hud />)}
      {status === "error" && (
        <ErrorScreen
          title="Rendering stopped"
          message={errorMessage}
          onRetry={restart}
        />
      )}
    </GameErrorBoundary>
  );
}
