import type { Quality } from "../core/device";

/** Player-adjustable options. Persisted per browser. */
export interface Settings {
  /** "auto" follows device detection and the performance monitor. */
  quality: "auto" | Quality;
  /** Maximum device-pixel ratio (render resolution). */
  maxDpr: number;
  bloom: boolean;
  ambientOcclusion: boolean;
  particles: boolean;
  /** Day/night cycle running. */
  dayNight: boolean;
  /** Real minutes per in-game day. */
  dayLength: number;
  masterVolume: number;
  sfxVolume: number;
  ambientVolume: number;
  muted: boolean;
  mouseSensitivity: number;
  invertY: boolean;
}

export const DEFAULT_SETTINGS: Settings = {
  quality: "auto",
  maxDpr: 2,
  bloom: true,
  ambientOcclusion: true,
  particles: true,
  dayNight: true,
  dayLength: 16,
  masterVolume: 0.8,
  sfxVolume: 0.9,
  ambientVolume: 0.6,
  muted: false,
  mouseSensitivity: 1,
  invertY: false,
};

const KEY = "neo-city:settings";

export function loadSettings(): Settings {
  try {
    const raw = window.localStorage.getItem(KEY);
    if (raw) return { ...DEFAULT_SETTINGS, ...(JSON.parse(raw) as Partial<Settings>) };
  } catch {
    // storage unavailable: defaults
  }
  return { ...DEFAULT_SETTINGS };
}

export function saveSettings(s: Settings) {
  try {
    window.localStorage.setItem(KEY, JSON.stringify(s));
  } catch {
    // ignore
  }
}
