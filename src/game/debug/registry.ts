/**
 * Dev-only `window.__NEO__` registry for inspection in the console and for
 * automated browser checks. A no-op in production builds.
 */
export function exposeDebug(key: string, value: unknown): () => void {
  if (process.env.NODE_ENV !== "development") return () => {};
  const w = window as unknown as { __NEO__?: Record<string, unknown> };
  const registry = (w.__NEO__ ??= {});
  registry[key] = value;
  return () => {
    if (registry[key] === value) delete registry[key];
  };
}
