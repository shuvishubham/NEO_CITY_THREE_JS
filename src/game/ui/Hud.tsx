"use client";

import { formatClock } from "../systems/TimeOfDay";
import { useGameStore } from "../stores/GameStoreProvider";
import { DialoguePanel } from "./Dialogue";
import { MissionHud } from "./MissionHud";

/** In-game HUD: missions, status, context prompt, speedometer, clock and controls line. */
export function Hud() {
  const locked = useGameStore((s) => s.pointerLocked);
  const mode = useGameStore((s) => s.mode);
  const prompt = useGameStore((s) => s.prompt);
  const speed = useGameStore((s) => s.speedKmh);
  const clock = useGameStore((s) => s.clock);
  const talking = useGameStore((s) => s.dialogue !== null);
  const look = locked ? "" : "Drag to look · ";
  const hint =
    mode === "driving"
      ? `${look}W/S drive · A/D steer · Space brake · E exit`
      : `${look}WASD move · Shift sprint · Space jump · Esc pause`;

  return (
    <>
      <MissionHud />
      <DialoguePanel />
      <p
        data-hud="clock"
        className="pointer-events-none absolute left-4 top-[5.6rem] z-10 rounded bg-neutral-950/60 px-2.5 py-1 font-mono text-xs tabular-nums tracking-widest text-neutral-300 backdrop-blur-sm"
      >
        {formatClock(clock)}
      </p>
      {prompt && !talking && (
        <p
          aria-live="polite"
          data-prompt
          className="pointer-events-none absolute left-1/2 top-[62%] z-10 -translate-x-1/2 whitespace-nowrap rounded bg-neutral-950/70 px-4 py-2 font-mono text-sm tracking-wider text-neutral-100 backdrop-blur-sm"
        >
          {prompt.startsWith("Press E") ? (
            <>
              <kbd className="mr-2 rounded border border-cyan-300 px-1.5 text-cyan-300">E</kbd>
              {prompt.slice("Press E ".length)}
            </>
          ) : (
            prompt
          )}
        </p>
      )}
      {mode === "driving" && (
        <div className="pointer-events-none absolute bottom-16 right-6 z-10 text-right font-mono text-neutral-100 drop-shadow">
          <span className="text-5xl font-bold tabular-nums">{speed}</span>
          <span className="ml-1 text-sm uppercase tracking-widest text-neutral-300">km/h</span>
        </div>
      )}
      {!talking && (
        <p className="pointer-events-none absolute bottom-4 left-1/2 z-10 -translate-x-1/2 whitespace-nowrap rounded bg-neutral-950/60 px-3 py-1.5 font-mono text-[11px] uppercase tracking-widest text-neutral-200 backdrop-blur-sm">
          {hint}
        </p>
      )}
    </>
  );
}
