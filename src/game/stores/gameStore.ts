import { createStore } from "zustand/vanilla";
import type { Quality } from "../core/device";
import type { MissionId, MissionStats, MissionView } from "../missions/types";
import { loadSettings, type Settings } from "./settings";

export type GameStatus = "loading" | "ready" | "error";

export interface Dialogue {
  npcId: number;
  name: string;
  persona: string;
  lines: string[];
  index: number;
}

export interface GameState {
  status: GameStatus;
  errorMessage: string | null;
  /** Current device pixel ratio chosen by the performance monitor. */
  dpr: number;
  /** Render tier: shadow resolution, AO and MSAA scale with it. */
  quality: Quality;
  /** Simulation paused (start screen, Esc menu, lost focus). */
  paused: boolean;
  /** In the game (false = main menu). */
  started: boolean;
  /** Has entered the game at least once this session ("Continue" vs "Play"). */
  played: boolean;
  /** Mouse is captured; otherwise look falls back to click-and-drag. */
  pointerLocked: boolean;
  /** The WebGL canvas, needed to request pointer lock from DOM UI. */
  canvas: HTMLCanvasElement | null;
  /** On foot or behind the wheel. */
  mode: "onFoot" | "driving";
  /** Contextual action hint, e.g. "Drive" when next to a car. */
  prompt: string | null;
  /** Vehicle speed for the HUD (km/h, rounded). */
  speedKmh: number;
  /** Open conversation with a pedestrian. */
  dialogue: Dialogue | null;
  /** In-game currency. */
  money: number;
  /** Last payout, for the HUD's "+$" flash (id changes on every payout). */
  lastEarned: { amount: number; id: number } | null;
  /** Briefing, active, or result of the current mission (null = free roam). */
  mission: MissionView | null;
  missionStats: Partial<Record<MissionId, MissionStats>>;
  /** UI → mission system (the pause menu lives outside the 3D scene). */
  missionRequest: "restart" | "abandon" | null;
  settings: Settings;
  /** In-game clock (hours, 0–24), published for the HUD and settings. */
  clock: number;
  /** UI → time of day: jump the clock to this hour. */
  timeRequest: number | null;
  setReady: () => void;
  /** Back to "loading" unless an error is being shown. */
  setLoading: () => void;
  setError: (message: string) => void;
  setDpr: (dpr: number) => void;
  setQuality: (quality: Quality) => void;
  setPaused: (paused: boolean) => void;
  /** Back to the main menu (game state is kept). */
  returnToMenu: () => void;
  setPointerLocked: (locked: boolean) => void;
  setCanvas: (canvas: HTMLCanvasElement | null) => void;
  setMode: (mode: "onFoot" | "driving") => void;
  setPrompt: (prompt: string | null) => void;
  setSpeedKmh: (speedKmh: number) => void;
  setDialogue: (dialogue: Dialogue | null) => void;
  setMission: (mission: MissionView | null) => void;
  patchMission: (patch: Partial<MissionView>) => void;
  earn: (amount: number) => void;
  recordCompletion: (id: MissionId, time: number) => void;
  requestMission: (request: "restart" | "abandon" | null) => void;
  updateSettings: (patch: Partial<Settings>) => void;
  setClock: (hour: number) => void;
  requestTime: (hour: number | null) => void;
  reset: () => void;
}

const initialState = {
  status: "loading" as GameStatus,
  errorMessage: null,
  dpr: 1.5,
  paused: true,
  started: false,
  played: false,
  pointerLocked: false,
  mode: "onFoot" as const,
  prompt: null,
  speedKmh: 0,
  dialogue: null,
};

/**
 * One store per mounted game, not a module singleton: Next can keep a hidden
 * /play instance alive (or tear it down) while a new one mounts, and a shared
 * store would let the old instance's cleanup clobber the new one's state.
 */
export const createGameStore = (quality: Quality = "high", saved: SavedProgress = loadProgress()) =>
  createStore<GameState>()((set) => ({
    ...initialState,
    quality,
    money: saved.money,
    lastEarned: null,
    mission: null,
    missionStats: saved.missionStats,
    missionRequest: null,
    settings: loadSettings(),
    clock: 17,
    timeRequest: null,
    canvas: null,
    setReady: () => set({ status: "ready", errorMessage: null }),
    setLoading: () =>
      set((s) => (s.status === "error" ? s : { status: "loading" })),
    setError: (message) => set({ status: "error", errorMessage: message }),
    setDpr: (dpr) => set({ dpr }),
    setQuality: (quality) => set({ quality }),
    setPaused: (paused) => set(paused ? { paused } : { paused, started: true, played: true }),
    returnToMenu: () => set({ started: false, paused: true }),
    setPointerLocked: (pointerLocked) => set({ pointerLocked }),
    setCanvas: (canvas) => set({ canvas }),
    setMode: (mode) => set({ mode }),
    setPrompt: (prompt) => set((s) => (s.prompt === prompt ? s : { prompt })),
    setSpeedKmh: (speedKmh) => set((s) => (s.speedKmh === speedKmh ? s : { speedKmh })),
    setDialogue: (dialogue) => set({ dialogue }),
    setMission: (mission) => set({ mission }),
    requestMission: (missionRequest) => set({ missionRequest }),
    updateSettings: (patch) => set((s) => ({ settings: { ...s.settings, ...patch } })),
    setClock: (clock) => set((s) => (s.clock === clock ? s : { clock })),
    requestTime: (timeRequest) => set({ timeRequest }),
    patchMission: (patch) => set((s) => (s.mission ? { mission: { ...s.mission, ...patch } } : s)),
    earn: (amount) =>
      set((s) => ({ money: s.money + amount, lastEarned: { amount, id: (s.lastEarned?.id ?? 0) + 1 } })),
    recordCompletion: (id, time) =>
      set((s) => {
        const prev = s.missionStats[id];
        return {
          missionStats: {
            ...s.missionStats,
            [id]: { completed: (prev?.completed ?? 0) + 1, bestTime: Math.min(prev?.bestTime ?? Infinity, time) },
          },
        };
      }),
    reset: () => set(initialState),
  }));

export type GameStore = ReturnType<typeof createGameStore>;

// ── Progress persistence (per browser; optional) ──────────────────────────

export interface SavedProgress {
  money: number;
  missionStats: Partial<Record<MissionId, MissionStats>>;
}

const SAVE_KEY = "neo-city:progress";

/** Storage can be unavailable (private mode, blocked): fall back to a fresh start. */
export function loadProgress(): SavedProgress {
  try {
    const raw = window.localStorage.getItem(SAVE_KEY);
    if (raw) {
      const p = JSON.parse(raw) as Partial<SavedProgress>;
      return { money: Math.max(0, Number(p.money) || 0), missionStats: p.missionStats ?? {} };
    }
  } catch {
    // ignore
  }
  return { money: 0, missionStats: {} };
}

export function saveProgress(p: SavedProgress) {
  try {
    window.localStorage.setItem(SAVE_KEY, JSON.stringify(p));
  } catch {
    // ignore
  }
}
