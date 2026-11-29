"use client";

import { useEffect, useState } from "react";

// Plain DOM, no browser APIs during render: safe as the server-rendered shell.

const TIPS = [
  "Walk into a glowing beacon to start a mission.",
  "Step in front of a slow car to stop it — then press E to take it.",
  "Hold Space while turning to slide the back end out.",
  "Pedestrians cross on their own green. Cars stop on red.",
  "The city lights up at night. Try a race after dark.",
  "Talk to people. Some of them have opinions about traffic.",
];

/** Skyline silhouette heights (rise in on a stagger). */
const SKYLINE = [38, 62, 46, 90, 54, 72, 120, 64, 84, 48, 100, 58, 76, 42, 66];

/** Branded loading screen: voxel skyline, wordmark, progress and tips. */
export function LoadingScreen({ label = "Loading" }: { label?: string }) {
  const [tip, setTip] = useState(0);
  useEffect(() => {
    const id = window.setInterval(() => setTip((t) => (t + 1) % TIPS.length), 3200);
    return () => window.clearInterval(id);
  }, []);
  const extrude = Array.from({ length: 6 }, (_, i) => `${i + 1}px ${i + 1}px 0 #0e7490`).join(", ");

  return (
    <div
      role="status"
      aria-live="polite"
      className="absolute inset-0 z-30 flex flex-col items-center justify-center overflow-hidden bg-gradient-to-b from-[#050811] via-[#0a1226] to-[#141b33] text-neutral-100"
    >
      {/* Voxel skyline rising along the bottom. */}
      <div className="absolute inset-x-0 bottom-0 flex h-44 items-end justify-center gap-1.5 opacity-60" aria-hidden>
        {SKYLINE.map((h, i) => (
          <div
            key={i}
            className="w-8 origin-bottom animate-[neo-rise_900ms_cubic-bezier(.2,.8,.2,1)_both] bg-gradient-to-t from-[#0b1430] to-[#1d2a52] sm:w-12"
            style={{ height: h, animationDelay: `${i * 70}ms` }}
          >
            {/* lit windows */}
            <div className="grid grid-cols-2 gap-1 p-1.5">
              {Array.from({ length: Math.floor(h / 14) * 2 }, (_, k) => (
                <span key={k} className={`h-1.5 ${(k * 7 + i * 3) % 5 === 0 ? "bg-amber-200/80" : "bg-cyan-200/10"}`} />
              ))}
            </div>
          </div>
        ))}
      </div>

      <h1
        className="relative font-mono text-5xl font-black uppercase leading-none tracking-[0.18em] text-cyan-100 sm:text-7xl"
        style={{ textShadow: `${extrude}, 0 0 28px rgba(34,227,240,0.45)` }}
      >
        Neo<span className="text-cyan-300">·</span>City
      </h1>
      <div className="relative mt-8 h-1 w-56 overflow-hidden rounded-full bg-neutral-800">
        <div className="h-full w-1/3 animate-[neo-load_1.2s_ease-in-out_infinite] rounded-full bg-cyan-400" />
      </div>
      <p className="relative mt-4 font-mono text-xs uppercase tracking-[0.3em] text-neutral-400">{label}…</p>
      <p className="relative mt-10 max-w-sm px-6 text-center text-sm text-neutral-400">
        <span className="mr-2 font-mono text-[10px] uppercase tracking-widest text-cyan-300">Tip</span>
        {TIPS[tip]}
      </p>
    </div>
  );
}
