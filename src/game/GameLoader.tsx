"use client";

import dynamic from "next/dynamic";
import { LoadingScreen } from "./ui/LoadingScreen";

// ssr:false keeps three / R3F / Rapier out of the server render entirely and
// splits the engine into its own client chunk. The loading fallback is plain
// markup, so server HTML and the first client render match (no hydration diff).
const GameRoot = dynamic(() => import("./GameRoot"), {
  ssr: false,
  loading: () => <LoadingScreen label="Loading engine" />,
});

export function GameLoader() {
  return <GameRoot />;
}
