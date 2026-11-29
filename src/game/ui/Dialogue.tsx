"use client";

import { useGameStore } from "../stores/GameStoreProvider";

/** Conversation panel. Keyboard driven so it works with the mouse captured. */
export function DialoguePanel() {
  const dialogue = useGameStore((s) => s.dialogue);
  if (!dialogue) return null;
  const last = dialogue.index >= dialogue.lines.length - 1;

  return (
    <div
      role="dialog"
      aria-label={`Talking to ${dialogue.name}`}
      className="pointer-events-none absolute inset-x-0 bottom-14 z-20 flex justify-center px-4"
    >
      <div className="w-full max-w-xl rounded-lg border border-neutral-700/70 bg-neutral-950/85 p-5 text-neutral-100 shadow-2xl backdrop-blur-sm">
        <div className="flex items-baseline justify-between gap-4">
          <h3 className="font-mono text-base font-bold tracking-widest text-cyan-300">{dialogue.name}</h3>
          <span className="font-mono text-[11px] uppercase tracking-widest text-neutral-500">{dialogue.persona}</span>
        </div>
        <p data-dialogue-line className="mt-3 text-lg leading-relaxed">
          “{dialogue.lines[dialogue.index]}”
        </p>
        <div className="mt-4 flex justify-between font-mono text-[11px] uppercase tracking-widest text-neutral-400">
          <span>
            {dialogue.index + 1} / {dialogue.lines.length}
          </span>
          <span>
            <kbd className="rounded border border-cyan-300 px-1 text-cyan-300">E</kbd> {last ? "Goodbye" : "Continue"}
            <span className="mx-2 text-neutral-600">·</span>
            <kbd className="rounded border border-neutral-500 px-1 text-neutral-300">Q</kbd> Leave
          </span>
        </div>
      </div>
    </div>
  );
}
