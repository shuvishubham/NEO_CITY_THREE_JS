import type { ReactElement } from "react";
import { Bloom, EffectComposer, N8AO, SMAA, ToneMapping, Vignette } from "@react-three/postprocessing";
import { ToneMappingMode } from "postprocessing";
import { useGameStore } from "../stores/GameStoreProvider";

/**
 * Post stack. The composer disables renderer tone mapping, so ToneMapping
 * must come after the HDR effects. Bloom runs on HDR values, which is what
 * makes lit windows, lamps and neon glow.
 *
 * Anti-aliasing is SMAA, not MSAA: 4× MSAA on the half-float target cost
 * ~20 fps at high DPR in testing, SMAA is nearly free.
 */
export function Effects() {
  const quality = useGameStore((s) => s.quality);
  const bloomOn = useGameStore((s) => s.settings.bloom);
  const aoOn = useGameStore((s) => s.settings.ambientOcclusion);
  const high = quality === "high";

  // Build the list without gaps (the composer expects effect children only)
  // and key the composer so toggling settings rebuilds its passes cleanly.
  const effects: ReactElement[] = [];
  if (high && aoOn) effects.push(<N8AO key="ao" aoRadius={2.5} distanceFalloff={1} intensity={2.2} quality="medium" halfRes />);
  if (bloomOn) {
    effects.push(
      <Bloom key="bloom" mipmapBlur luminanceThreshold={1} luminanceSmoothing={0.2} intensity={high ? 0.85 : 0.7} />,
    );
  }
  if (high) effects.push(<Vignette key="vignette" offset={0.25} darkness={0.45} />);
  effects.push(<ToneMapping key="tone" mode={ToneMappingMode.ACES_FILMIC} />);
  effects.push(<SMAA key="smaa" />);

  return (
    <EffectComposer key={`${quality}-${bloomOn}-${aoOn}`} multisampling={0}>
      {effects}
    </EffectComposer>
  );
}
