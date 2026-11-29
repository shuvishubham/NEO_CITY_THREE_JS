export type Quality = "high" | "low";

/** Browser-only first guess at a render tier; PerformanceMonitor refines it. */
export function detectQuality(): Quality {
  // `?quality=low|high` overrides detection (testing, or a manual escape hatch).
  const forced = new URLSearchParams(window.location.search).get("quality");
  if (forced === "low" || forced === "high") return forced;
  const coarse = window.matchMedia?.("(pointer: coarse)").matches ?? false;
  const cores = navigator.hardwareConcurrency ?? 8;
  return coarse || cores <= 4 ? "low" : "high";
}
