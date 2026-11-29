"use client";

import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { useStore } from "zustand";
import { detectQuality } from "../core/device";
import { createGameStore, saveProgress, type GameState, type GameStore } from "./gameStore";
import { saveSettings } from "./settings";

const GameStoreContext = createContext<GameStore | null>(null);

export function GameStoreProvider({ children }: { children: ReactNode }) {
  const [store] = useState(() => {
    const s = createGameStore(detectQuality());
    // A fixed quality choice in settings overrides device detection.
    const q = s.getState().settings.quality;
    if (q !== "auto") s.getState().setQuality(q);
    return s;
  });
  // Persist money and mission records whenever they change.
  useEffect(
    () =>
      store.subscribe((s, prev) => {
        if (s.money !== prev.money || s.missionStats !== prev.missionStats) {
          saveProgress({ money: s.money, missionStats: s.missionStats });
        }
        if (s.settings !== prev.settings) {
          saveSettings(s.settings);
          if (s.settings.quality !== prev.settings.quality && s.settings.quality !== "auto") {
            s.setQuality(s.settings.quality);
          }
        }
      }),
    [store],
  );
  return (
    <GameStoreContext.Provider value={store}>
      {children}
    </GameStoreContext.Provider>
  );
}

/** Raw store handle, for reading state outside render (e.g. inside useFrame). */
export function useGameStoreApi(): GameStore {
  const store = useContext(GameStoreContext);
  if (!store) throw new Error("useGameStore must be used inside <GameStoreProvider>");
  return store;
}

export function useGameStore<T>(selector: (state: GameState) => T): T {
  return useStore(useGameStoreApi(), selector);
}
