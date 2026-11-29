import type { Axis } from "../world/city/navigation";

export type SignalState = "green" | "amber" | "red";

// One city-wide cycle (a simple green wave): north–south traffic (z axis)
// gets green, then amber, all-red, then east–west (x axis), and so on.
const GREEN = 11;
const AMBER = 2.5;
const ALL_RED = 1.5;
const HALF = GREEN + AMBER + ALL_RED;

/** Pure timer; everything that cares about signals reads it. */
export class TrafficSignals {
  time = 0;
  /** Bumps whenever any light changes, so renderers only update then. */
  version = 0;
  private last = "";

  update(dt: number) {
    this.time = (this.time + dt) % (HALF * 2);
    const key = `${this.state("x")}${this.state("z")}`;
    if (key !== this.last) {
      this.last = key;
      this.version++;
    }
  }

  /** Light shown to traffic travelling along `axis`. */
  state(axis: Axis): SignalState {
    const t = axis === "z" ? this.time : (this.time + HALF) % (HALF * 2);
    if (t < GREEN) return "green";
    if (t < GREEN + AMBER) return "amber";
    return "red";
  }

  /** Seconds of green left for `axis` (0 if not green). */
  greenLeft(axis: Axis) {
    const t = axis === "z" ? this.time : (this.time + HALF) % (HALF * 2);
    return t < GREEN ? GREEN - t : 0;
  }
}
