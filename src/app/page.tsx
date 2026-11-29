import Link from "next/link";

const extrude = Array.from({ length: 6 }, (_, i) => `${i + 1}px ${i + 1}px 0 #0e7490`).join(", ");

export default function Home() {
  return (
    <main className="relative flex flex-1 flex-col items-center justify-center overflow-hidden bg-gradient-to-b from-[#050811] via-[#0a1226] to-[#141b33] px-4 text-neutral-100">
      <h1
        className="font-mono text-5xl font-black uppercase leading-none tracking-[0.18em] text-cyan-100 sm:text-7xl"
        style={{ textShadow: `${extrude}, 0 0 28px rgba(34,227,240,0.45)` }}
      >
        Neo<span className="text-cyan-300">·</span>City
      </h1>
      <p className="mt-5 max-w-md text-center font-mono text-xs uppercase tracking-[0.35em] text-neutral-400">
        An open voxel city
      </p>
      <Link
        href="/play"
        className="mt-10 rounded border border-cyan-300 bg-cyan-400/15 px-8 py-3 font-mono text-sm uppercase tracking-[0.25em] text-cyan-100 transition hover:bg-cyan-400/25"
      >
        Enter the city
      </Link>
    </main>
  );
}
