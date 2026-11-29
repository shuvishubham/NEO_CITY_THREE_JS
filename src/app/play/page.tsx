import type { Metadata } from "next";
import { GameLoader } from "@/game/GameLoader";

export const metadata: Metadata = {
  title: "Play · NEO CITY",
};

// Server Component: renders only the positioned viewport container.
// Everything WebGL lives behind the client-only GameLoader boundary.
export default function PlayPage() {
  return (
    <main className="fixed inset-0 overflow-hidden bg-neutral-950">
      <GameLoader />
    </main>
  );
}
