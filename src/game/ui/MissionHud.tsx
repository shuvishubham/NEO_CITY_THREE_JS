"use client";

import { useEffect, useState } from "react";
import { formatTime } from "../missions/MissionManager";
import type { MissionType, MissionView } from "../missions/types";
import { useGameStore } from "../stores/GameStoreProvider";

const TYPE_STYLE: Record<MissionType, { label: string; text: string; bar: string; border: string }> = {
  delivery: { label: "Delivery", text: "text-amber-300", bar: "bg-amber-400", border: "border-amber-400/60" },
  race: { label: "Checkpoint race", text: "text-cyan-300", bar: "bg-cyan-400", border: "border-cyan-400/60" },
  collection: { label: "Collection", text: "text-pink-300", bar: "bg-pink-400", border: "border-pink-400/60" },
};

const money = (n: number) => `$${n.toLocaleString("en-US")}`;
const card = "rounded-lg border border-neutral-700/60 bg-neutral-950/75 text-neutral-100 shadow-xl backdrop-blur-sm";

/** Everything mission-related on screen, plus the player status card. */
export function MissionHud() {
  const mission = useGameStore((s) => s.mission);
  return (
    <>
      <StatusCard />
      {mission?.status === "active" && <ObjectiveCard m={mission} />}
      {mission?.status === "briefing" && <Briefing m={mission} />}
      {(mission?.status === "completed" || mission?.status === "failed") && <Result m={mission} />}
    </>
  );
}

/** Top-left: money (with payout flash), on-foot / driving state, missions done. */
function StatusCard() {
  const cash = useGameStore((s) => s.money);
  const earned = useGameStore((s) => s.lastEarned);
  const mode = useGameStore((s) => s.mode);
  const done = useGameStore((s) => Object.values(s.missionStats).reduce((n, st) => n + (st?.completed ?? 0), 0));
  const [flash, setFlash] = useState<number | null>(null);

  useEffect(() => {
    if (!earned) return;
    setFlash(earned.amount);
    const t = window.setTimeout(() => setFlash(null), 2500);
    return () => window.clearTimeout(t);
  }, [earned]);

  return (
    <div className={`pointer-events-none absolute left-4 top-4 z-10 w-52 px-4 py-3 ${card}`} data-hud="status">
      <div className="flex items-baseline justify-between">
        <span className="font-mono text-2xl font-bold tabular-nums text-emerald-300" data-hud="money">
          {money(cash)}
        </span>
        {flash !== null && (
          <span className="animate-pulse font-mono text-sm font-bold text-emerald-300">+{money(flash)}</span>
        )}
      </div>
      <div className="mt-2 flex items-center justify-between font-mono text-[11px] uppercase tracking-widest">
        <span className="flex items-center gap-1.5 text-neutral-300">
          <span className={`inline-block h-2 w-2 rounded-full ${mode === "driving" ? "bg-cyan-400" : "bg-emerald-400"}`} />
          {mode === "driving" ? "Driving" : "On foot"}
        </span>
        <span className="text-neutral-500">{done} done</span>
      </div>
    </div>
  );
}

/** Top-right: current mission, objective, progress, timer and a pointer to the target. */
function ObjectiveCard({ m }: { m: MissionView }) {
  const style = TYPE_STYLE[m.type];
  const urgent = m.timeLeft <= 10;
  const pct = m.progress ? (m.progress.current / m.progress.total) * 100 : 0;
  return (
    <div className={`pointer-events-none absolute right-4 top-4 z-10 w-72 overflow-hidden ${card}`} data-hud="mission">
      <div className={`h-1 ${style.bar}`} />
      <div className="px-4 py-3">
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className={`font-mono text-[10px] uppercase tracking-[0.2em] ${style.text}`}>{style.label}</p>
            <h3 className="font-mono text-base font-bold tracking-wide">{m.title}</h3>
          </div>
          <span
            data-hud="timer"
            className={`font-mono text-xl font-bold tabular-nums ${urgent ? "animate-pulse text-red-400" : "text-neutral-100"}`}
          >
            {formatTime(m.timeLeft)}
          </span>
        </div>
        <p className="mt-2 text-sm text-neutral-200" data-hud="objective">
          {m.objective}
        </p>
        {m.progress && (
          <div className="mt-3">
            <div className="flex justify-between font-mono text-[10px] uppercase tracking-widest text-neutral-400">
              <span>{m.progress.label}</span>
              <span data-hud="progress">
                {m.progress.current} / {m.progress.total}
              </span>
            </div>
            <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-neutral-800">
              <div className={`h-full rounded-full ${style.bar} transition-[width] duration-300`} style={{ width: `${pct}%` }} />
            </div>
          </div>
        )}
        {m.distance !== null && (
          <div className="mt-3 flex items-center gap-2 font-mono text-xs text-neutral-300">
            <svg viewBox="0 0 24 24" className={`h-5 w-5 ${style.text}`} style={{ transform: `rotate(${m.bearing}rad)` }} aria-hidden>
              <path d="M12 2 L19 20 L12 15 L5 20 Z" fill="currentColor" />
            </svg>
            <span data-hud="distance">{m.distance} m</span>
          </div>
        )}
      </div>
    </div>
  );
}

function Keys({ primary, secondary }: { primary: string; secondary: string }) {
  return (
    <div className="mt-5 flex justify-end gap-4 font-mono text-xs uppercase tracking-widest">
      <span className="text-neutral-400">
        <kbd className="mr-1.5 rounded border border-neutral-500 px-1.5 text-neutral-300">Q</kbd>
        {secondary}
      </span>
      <span className="text-cyan-300">
        <kbd className="mr-1.5 rounded border border-cyan-300 px-1.5">E</kbd>
        {primary}
      </span>
    </div>
  );
}

/** Mission description shown when stepping into a start marker. */
function Briefing({ m }: { m: MissionView }) {
  const style = TYPE_STYLE[m.type];
  return (
    <div className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center px-4">
      <div role="dialog" aria-label={`Mission: ${m.title}`} className={`w-full max-w-md overflow-hidden ${card} border ${style.border}`}>
        <div className={`h-1 ${style.bar}`} />
        <div className="p-6">
          <p className={`font-mono text-[11px] uppercase tracking-[0.25em] ${style.text}`}>{style.label}</p>
          <h2 className="mt-1 font-mono text-2xl font-bold tracking-wide">{m.title}</h2>
          <p className="mt-3 text-sm leading-relaxed text-neutral-300">{m.description}</p>
          <ul className="mt-4 space-y-1 text-sm">
            {m.briefing.map((b) => (
              <li key={b} className="flex gap-2">
                <span className={style.text}>▸</span>
                {b}
              </li>
            ))}
          </ul>
          <div className="mt-5 grid grid-cols-2 gap-3 font-mono text-xs">
            <div className="rounded border border-neutral-700/70 px-3 py-2">
              <p className="uppercase tracking-widest text-neutral-500">Time limit</p>
              <p className="mt-0.5 text-base text-neutral-100">{formatTime(m.timeLimit).replace(/\.0$/, "")}</p>
            </div>
            <div className="rounded border border-neutral-700/70 px-3 py-2">
              <p className="uppercase tracking-widest text-neutral-500">Reward</p>
              <p className="mt-0.5 text-base text-emerald-300">{money(m.reward)} + bonus</p>
            </div>
          </div>
          {m.requirement && (
            <p className="mt-3 font-mono text-xs uppercase tracking-widest text-amber-300">⚠ {m.requirement}</p>
          )}
          <Keys primary="Start" secondary="Not now" />
        </div>
      </div>
    </div>
  );
}

/** Mission complete / failed. */
function Result({ m }: { m: MissionView }) {
  const won = m.status === "completed";
  return (
    <div className="pointer-events-none absolute inset-x-0 top-[22%] z-20 flex justify-center px-4">
      <div
        role="dialog"
        aria-label={won ? "Mission complete" : "Mission failed"}
        data-hud="result"
        className={`w-full max-w-sm px-6 py-5 text-center ${card} border ${won ? "border-emerald-400/60" : "border-red-400/60"}`}
      >
        <p className={`font-mono text-xs uppercase tracking-[0.3em] ${won ? "text-emerald-300" : "text-red-400"}`}>
          {won ? "Mission complete" : "Mission failed"}
        </p>
        <h2 className="mt-1 font-mono text-xl font-bold">{m.title}</h2>
        {won && m.result && <p className="mt-3 font-mono text-3xl font-bold text-emerald-300">+{money(m.result.reward)}</p>}
        {m.result && <p className="mt-2 text-sm text-neutral-300">{m.result.message}</p>}
        <Keys primary={won ? "Play again" : "Retry"} secondary="Close" />
      </div>
    </div>
  );
}
