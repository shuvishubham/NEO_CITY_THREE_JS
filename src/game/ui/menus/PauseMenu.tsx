"use client";

import { useEffect, useState } from "react";
import { useGameStore, useGameStoreApi } from "../../stores/GameStoreProvider";
import { ControlsList, Logo, MenuButton, Panel } from "./kit";
import { useEnterGame } from "./MainMenu";
import { SettingsScreen } from "./SettingsScreen";

/** In-game pause: resume, settings, mission controls, back to the title. */
export function PauseMenu() {
  const store = useGameStoreApi();
  const mission = useGameStore((s) => s.mission);
  const money = useGameStore((s) => s.money);
  const resume = useEnterGame();
  const [screen, setScreen] = useState<"pause" | "settings">("pause");

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.code !== "Escape") return;
      if (screen === "settings") setScreen("pause");
      else resume();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [screen, resume]);

  const missionAction = (request: "restart" | "abandon") => {
    store.getState().requestMission(request);
    resume();
  };

  return (
    <div className="absolute inset-0 z-20 flex items-center justify-center bg-neutral-950/55 px-4 backdrop-blur-[3px]">
      {screen === "settings" ? (
        <SettingsScreen onBack={() => setScreen("pause")} />
      ) : (
        <Panel className="w-full max-w-sm">
          <div className="flex items-end justify-between">
            <Logo size="md" />
            <span className="font-mono text-sm text-emerald-300">${money.toLocaleString("en-US")}</span>
          </div>
          <p className="mt-2 font-mono text-xs uppercase tracking-[0.3em] text-neutral-400">Paused</p>
          {mission?.status === "active" && (
            <div className="mt-5 rounded border border-neutral-700/70 p-3">
              <p className="font-mono text-[11px] uppercase tracking-widest text-neutral-400">Current mission</p>
              <p className="font-mono text-sm font-bold">{mission.title}</p>
              <div className="mt-2 grid grid-cols-2 gap-2">
                <MenuButton onClick={() => missionAction("restart")}>Restart mission</MenuButton>
                <MenuButton danger onClick={() => missionAction("abandon")}>
                  Abandon
                </MenuButton>
              </div>
            </div>
          )}
          <div className="mt-5 space-y-2.5">
            <MenuButton primary autoFocus onClick={resume}>
              Resume
            </MenuButton>
            <MenuButton onClick={() => setScreen("settings")}>Settings</MenuButton>
            <MenuButton onClick={() => store.getState().returnToMenu()}>Main menu</MenuButton>
          </div>
          <details className="mt-5 text-neutral-300">
            <summary className="cursor-pointer font-mono text-[11px] uppercase tracking-widest text-neutral-500 hover:text-neutral-300">
              Controls
            </summary>
            <div className="mt-3">
              <ControlsList />
            </div>
          </details>
        </Panel>
      )}
    </div>
  );
}
