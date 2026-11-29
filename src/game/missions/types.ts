export type MissionId = "courier" | "circuit" | "shards";
export type MissionType = "delivery" | "race" | "collection";
export type MissionStatus = "briefing" | "active" | "completed" | "failed";

/** A point the player must reach (pickup, drop-off, race gate). */
export interface ReachObjective {
  kind: "reach";
  label: string;
  marker: "package" | "dropoff" | "checkpoint";
  x: number;
  y: number;
  z: number;
  radius: number;
  /** Gate facing (race checkpoints). */
  heading?: number;
}

/** A set of items to pick up anywhere, in any order. */
export interface CollectObjective {
  kind: "collect";
  label: string;
  items: { x: number; y: number; z: number; taken: boolean }[];
  radius: number;
}

export type Objective = ReachObjective | CollectObjective;

/** What the HUD shows. Lives in the Zustand store; written by MissionManager. */
export interface MissionView {
  id: MissionId;
  type: MissionType;
  title: string;
  description: string;
  briefing: string[];
  requirement: string | null;
  status: MissionStatus;
  objective: string;
  progress: { current: number; total: number; label: string } | null;
  timeLimit: number;
  timeLeft: number;
  reward: number;
  /** Distance (m) and screen bearing (radians, clockwise from up) to the current target. */
  distance: number | null;
  bearing: number;
  result: { reward: number; message: string } | null;
}

export interface MissionStats {
  completed: number;
  bestTime: number | null;
}
