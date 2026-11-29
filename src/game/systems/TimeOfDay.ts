import { Color, Vector3 } from "three";
import { clamp01, lerp } from "../core/math";

const smooth = (a: number, b: number, x: number) => {
  const t = clamp01((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};

// Palette keyframes for the light, sky and fog.
const C = {
  sunNoon: new Color("#fff1dc"),
  sunGolden: new Color("#ffad66"),
  moon: new Color("#8ea6ff"),
  skyDay: new Color("#a9c6ff"),
  skyNight: new Color("#4b64a6"),
  groundDay: new Color("#7d6a52"),
  groundNight: new Color("#1b1d2a"),
  fogDay: new Color("#c4cbd3"),
  fogGolden: new Color("#d9b49a"),
  fogNight: new Color("#16203a"),
};

/** Everything the renderer needs for one moment of the day. */
export interface DayState {
  hour: number;
  /** Unit vector towards the key light (sun by day, moon by night). */
  keyDir: Vector3;
  keyColor: Color;
  keyIntensity: number;
  sunDir: Vector3;
  hemiSky: Color;
  hemiGround: Color;
  hemiIntensity: number;
  fogColor: Color;
  fogDensity: number;
  envIntensity: number;
  /** 0 = full day, 1 = full night. */
  night: number;
  /** Streetlights / headlights on (dusk → dawn), 0–1. */
  lamps: number;
  /** Multiplier for lit windows. */
  windows: number;
  /** Low-sun warmth, 0–1. */
  golden: number;
}

/**
 * The in-game clock and the look it implies. Pure: no scene access. The
 * atmosphere component applies `state` to lights, sky and materials.
 */
export class TimeOfDay {
  hour: number;
  /** Real seconds per in-game day. */
  dayLength: number;
  running = true;
  readonly state: DayState = {
    hour: 0,
    keyDir: new Vector3(),
    keyColor: new Color(),
    keyIntensity: 0,
    sunDir: new Vector3(),
    hemiSky: new Color(),
    hemiGround: new Color(),
    hemiIntensity: 0,
    fogColor: new Color(),
    fogDensity: 0,
    envIntensity: 0,
    night: 0,
    lamps: 0,
    windows: 1,
    golden: 0,
  };

  constructor(hour = 17, dayLengthMinutes = 16) {
    this.hour = hour;
    this.dayLength = dayLengthMinutes * 60;
    this.compute();
  }

  update(dt: number) {
    if (this.running) this.hour = (this.hour + (dt / this.dayLength) * 24) % 24;
    this.compute();
  }

  set(hour: number) {
    this.hour = ((hour % 24) + 24) % 24;
    this.compute();
  }

  private compute() {
    const s = this.state;
    s.hour = this.hour;
    // Sun rises in the east (+x) at 06:00, peaks ~62° at noon, sets at 18:00.
    const a = ((this.hour - 6) / 12) * Math.PI;
    s.sunDir.set(-Math.cos(a), Math.sin(a) * 0.85, 0.45).normalize();

    const elev = s.sunDir.y;
    const day = smooth(-0.04, 0.22, elev);
    s.night = 1 - smooth(-0.2, 0.04, elev);
    s.golden = day * (1 - smooth(0.08, 0.5, elev));
    // Lamps switch on around sunset, not in late-afternoon daylight.
    s.lamps = 1 - smooth(-0.03, 0.1, elev);
    s.windows = lerp(0.8, 1.35, s.night);

    // One shadow-casting key light: the sun by day, the moon by night (they
    // swap while both are dim, just below the horizon).
    if (elev > -0.08) {
      s.keyDir.copy(s.sunDir);
      if (s.keyDir.y < 0.06) s.keyDir.y = 0.06; // keep shadows sane at the horizon
      s.keyDir.normalize();
      s.keyColor.copy(C.sunNoon).lerp(C.sunGolden, s.golden);
      s.keyIntensity = 3.3 * day;
    } else {
      s.keyDir.set(-s.sunDir.x, 0.75, -s.sunDir.z * 0.5).normalize();
      s.keyColor.copy(C.moon);
      // Moonlight: bright enough to read the street, cool enough to feel like night.
      s.keyIntensity = 1.2 * smooth(-0.08, -0.3, elev);
    }

    s.hemiSky.copy(C.skyNight).lerp(C.skyDay, day);
    s.hemiGround.copy(C.groundNight).lerp(C.groundDay, day);
    s.hemiIntensity = lerp(1.5, 0.42, day);
    s.fogColor.copy(C.fogNight).lerp(C.fogDay, day).lerp(C.fogGolden, s.golden * 0.6);
    s.fogDensity = lerp(0.0022, 0.0016, day);
    s.envIntensity = lerp(0.28, 0.45, day);
  }
}

/** "17:45" */
export function formatClock(hour: number) {
  const h = Math.floor(hour);
  const m = Math.floor((hour - h) * 60);
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}
