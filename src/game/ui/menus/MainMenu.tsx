"use client";

import { useEffect, useState } from "react";
import { audio } from "../../audio/AudioEngine";
import { requestPointerLock } from "../../input/PlayerInput";
import { formatClock } from "../../systems/TimeOfDay";
import { useGameStore, useGameStoreApi } from "../../stores/GameStoreProvider";
import { ControlsList, Logo, MenuButton, Panel } from "./kit";
import { SettingsScreen } from "./SettingsScreen";

/** Enter the game: unpause, capture the mouse, wake the audio. */
export function useEnterGame() {
  const store = useGameStoreApi();
  return () => {
    audio.unlock();
    store.getState().setPaused(false);
    const canvas = store.getState().canvas;
    // Without pointer lock (unsupported/refused) look falls back to click-drag.
    if (canvas) void requestPointerLock(canvas);
  };
}

/** Title screen over a slow cinematic orbit of the living city. */
export function MainMenu() {
  const played = useGameStore((s) => s.played);
  const money = useGameStore((s) => s.money);
  const clock = useGameStore((s) => s.clock);
  const done = useGameStore((s) => Object.values(s.missionStats).reduce((n, st) => n + (st?.completed ?? 0), 0));
  const enter = useEnterGame();
  const [screen, setScreen] = useState<"main" | "settings" | "controls">("main");

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.code === "Escape" && screen !== "main") setScreen("main");
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [screen]);

  return (
    <div className="absolute inset-0 z-20 flex items-center bg-gradient-to-r from-neutral-950/90 via-neutral-950/45 to-transparent px-6 sm:px-16">
      {screen === "main" && (
        <div className="w-full max-w-sm">
          <Logo />
          <p className="mt-4 font-mono text-xs uppercase tracking-[0.35em] text-neutral-400">An open voxel city</p>
          <div className="mt-10 space-y-2.5">
            <MenuButton primary autoFocus onClick={enter} hint="Enter">
              {played ? "Continue" : "Play"}
            </MenuButton>
            <MenuButton onClick={() => setScreen("settings")}>Settings</MenuButton>
            <MenuButton onClick={() => setScreen("controls")}>How to play</MenuButton>
          </div>
          <div className="mt-10 flex gap-6 font-mono text-[11px] uppercase tracking-widest text-neutral-500">
            <span>
              <span className="text-emerald-300">${money.toLocaleString("en-US")}</span> earned
            </span>
            <span>{done} missions</span>
            <span>{formatClock(clock)}</span>
          </div>
        </div>
      )}
      {screen === "settings" && <SettingsScreen onBack={() => setScreen("main")} />}
      {screen === "controls" && (
        <Panel className="w-full max-w-md">
          <h2 className="font-mono text-xl font-bold uppercase tracking-[0.25em]">How to play</h2>
          <p className="mt-3 text-sm leading-relaxed text-neutral-300">
            Explore the city on foot or by car. Walk into a glowing beacon to start a mission, talk to people, and take any
            car you can catch.
          </p>
          <div className="mt-5">
            <ControlsList />
          </div>
          <div className="mt-6">
            <MenuButton onClick={() => setScreen("main")} hint="Esc">
              Back
            </MenuButton>
          </div>
        </Panel>
      )}
    </div>
  );
}
