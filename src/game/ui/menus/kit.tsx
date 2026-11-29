"use client";

import type { ReactNode } from "react";
import { uiSound } from "../../audio/AudioEngine";

/** The NEO CITY wordmark: blocky letters with a stepped voxel extrusion. */
export function Logo({ size = "lg" }: { size?: "lg" | "md" }) {
  const extrude = Array.from({ length: 6 }, (_, i) => `${i + 1}px ${i + 1}px 0 #0e7490`).join(", ");
  return (
    <h1
      className={`font-mono font-black uppercase leading-none tracking-[0.18em] text-cyan-100 ${size === "lg" ? "text-5xl sm:text-7xl" : "text-3xl"}`}
      style={{ textShadow: `${extrude}, 0 0 28px rgba(34,227,240,0.45)` }}
    >
      Neo<span className="text-cyan-300">·</span>City
    </h1>
  );
}

export function MenuButton({
  children,
  onClick,
  primary,
  danger,
  autoFocus,
  hint,
}: {
  children: ReactNode;
  onClick: () => void;
  primary?: boolean;
  danger?: boolean;
  autoFocus?: boolean;
  hint?: string;
}) {
  const tone = primary
    ? "border-cyan-300 bg-cyan-400/15 text-cyan-100 hover:bg-cyan-400/25"
    : danger
      ? "border-red-400/60 text-red-200 hover:bg-red-400/10"
      : "border-neutral-600/80 text-neutral-200 hover:border-neutral-400 hover:bg-white/5";
  return (
    <button
      type="button"
      autoFocus={autoFocus}
      onMouseEnter={() => uiSound("uiHover")}
      onClick={() => {
        uiSound(danger ? "uiBack" : "uiClick");
        onClick();
      }}
      className={`group flex w-full items-center justify-between rounded border px-4 py-2.5 text-left font-mono text-sm uppercase tracking-[0.2em] transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-cyan-300 ${tone}`}
    >
      <span>{children}</span>
      {hint && <span className="text-[10px] tracking-widest text-neutral-500 group-hover:text-neutral-300">{hint}</span>}
    </button>
  );
}

export function Panel({ children, className = "" }: { children: ReactNode; className?: string }) {
  return (
    <div className={`rounded-xl border border-neutral-700/60 bg-neutral-950/80 p-6 text-neutral-100 shadow-2xl backdrop-blur-md ${className}`}>
      {children}
    </div>
  );
}

export function Row({ label, children, note }: { label: string; children: ReactNode; note?: string }) {
  return (
    <div className="flex items-center justify-between gap-4 py-2">
      <div>
        <p className="font-mono text-xs uppercase tracking-widest text-neutral-200">{label}</p>
        {note && <p className="mt-0.5 text-[11px] text-neutral-500">{note}</p>}
      </div>
      <div className="shrink-0">{children}</div>
    </div>
  );
}

export function Toggle({ value, onChange, label }: { value: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={value}
      aria-label={label}
      onClick={() => {
        uiSound("uiClick");
        onChange(!value);
      }}
      className={`relative h-6 w-11 rounded-full border transition ${value ? "border-cyan-300 bg-cyan-400/40" : "border-neutral-600 bg-neutral-800"}`}
    >
      <span className={`absolute top-0.5 h-4 w-4 rounded-sm bg-neutral-100 transition-all ${value ? "left-6" : "left-0.5"}`} />
    </button>
  );
}

export function Slider({
  value,
  min,
  max,
  step,
  onChange,
  label,
  format = (v) => `${Math.round(v * 100)}%`,
}: {
  value: number;
  min: number;
  max: number;
  step: number;
  onChange: (v: number) => void;
  label: string;
  format?: (v: number) => string;
}) {
  return (
    <div className="flex items-center gap-3">
      <input
        type="range"
        aria-label={label}
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        className="h-1 w-36 cursor-pointer accent-cyan-400"
      />
      <span className="w-12 text-right font-mono text-xs tabular-nums text-neutral-300">{format(value)}</span>
    </div>
  );
}

export function Segmented<T extends string | number>({
  value,
  options,
  onChange,
  label,
}: {
  value: T;
  options: { value: T; label: string }[];
  onChange: (v: T) => void;
  label: string;
}) {
  return (
    <div role="radiogroup" aria-label={label} className="flex overflow-hidden rounded border border-neutral-600">
      {options.map((o) => (
        <button
          key={String(o.value)}
          type="button"
          role="radio"
          aria-checked={o.value === value}
          onClick={() => {
            uiSound("uiClick");
            onChange(o.value);
          }}
          className={`px-3 py-1 font-mono text-[11px] uppercase tracking-widest transition ${o.value === value ? "bg-cyan-400/25 text-cyan-100" : "text-neutral-400 hover:bg-white/5"}`}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

export const CONTROLS: [string, string][] = [
  ["W A S D", "Move / drive"],
  ["Mouse", "Look around"],
  ["Shift", "Sprint"],
  ["Space", "Jump / brake"],
  ["E", "Talk · enter, exit or take a car"],
  ["Q", "Leave a conversation / decline"],
  ["Scroll", "Camera distance"],
  ["Esc", "Pause"],
];

export function ControlsList() {
  return (
    <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-1.5 font-mono text-sm">
      {CONTROLS.map(([key, action]) => (
        <div key={key} className="contents">
          <dt className="text-cyan-300">{key}</dt>
          <dd className="text-neutral-300">{action}</dd>
        </div>
      ))}
    </dl>
  );
}
