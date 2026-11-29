"use client";

import { useState } from "react";
import { formatClock } from "../../systems/TimeOfDay";
import { useGameStore, useGameStoreApi } from "../../stores/GameStoreProvider";
import { DEFAULT_SETTINGS } from "../../stores/settings";
import { MenuButton, Panel, Row, Segmented, Slider, Toggle } from "./kit";

type Tab = "graphics" | "world" | "audio" | "controls";
const TABS: { id: Tab; label: string }[] = [
  { id: "graphics", label: "Graphics" },
  { id: "world", label: "World" },
  { id: "audio", label: "Audio" },
  { id: "controls", label: "Controls" },
];

/** Settings, applied live and saved per browser. */
export function SettingsScreen({ onBack }: { onBack: () => void }) {
  const store = useGameStoreApi();
  const s = useGameStore((st) => st.settings);
  const clock = useGameStore((st) => st.clock);
  const [tab, setTab] = useState<Tab>("graphics");
  const set = store.getState().updateSettings;

  return (
    <Panel className="w-full max-w-lg">
      <div className="flex items-baseline justify-between">
        <h2 className="font-mono text-xl font-bold uppercase tracking-[0.25em]">Settings</h2>
        <button
          type="button"
          onClick={() => set({ ...DEFAULT_SETTINGS })}
          className="font-mono text-[10px] uppercase tracking-widest text-neutral-500 hover:text-neutral-300"
        >
          Reset defaults
        </button>
      </div>
      <div role="tablist" className="mt-4 flex gap-1 border-b border-neutral-800">
        {TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            aria-selected={tab === t.id}
            onClick={() => setTab(t.id)}
            className={`-mb-px border-b-2 px-3 py-2 font-mono text-xs uppercase tracking-widest ${tab === t.id ? "border-cyan-300 text-cyan-100" : "border-transparent text-neutral-500 hover:text-neutral-300"}`}
          >
            {t.label}
          </button>
        ))}
      </div>

      <div className="mt-3 min-h-64 divide-y divide-neutral-800/70">
        {tab === "graphics" && (
          <>
            <Row label="Quality" note="Shadows, ambient occlusion, effects">
              <Segmented
                label="Quality"
                value={s.quality}
                options={[
                  { value: "auto", label: "Auto" },
                  { value: "high", label: "High" },
                  { value: "low", label: "Low" },
                ]}
                onChange={(quality) => set({ quality })}
              />
            </Row>
            <Row label="Resolution" note="Maximum render scale">
              <Slider label="Resolution" value={s.maxDpr} min={0.75} max={2} step={0.25} onChange={(maxDpr) => set({ maxDpr })} format={(v) => `${v.toFixed(2)}×`} />
            </Row>
            <Row label="Bloom" note="Glow on lights, neon and windows">
              <Toggle label="Bloom" value={s.bloom} onChange={(bloom) => set({ bloom })} />
            </Row>
            <Row label="Ambient occlusion" note="High quality only">
              <Toggle label="Ambient occlusion" value={s.ambientOcclusion} onChange={(ambientOcclusion) => set({ ambientOcclusion })} />
            </Row>
            <Row label="Particles & wildlife" note="Birds, motes, spray, tyre smoke">
              <Toggle label="Particles" value={s.particles} onChange={(particles) => set({ particles })} />
            </Row>
          </>
        )}
        {tab === "world" && (
          <>
            <Row label="Day / night cycle">
              <Toggle label="Day / night cycle" value={s.dayNight} onChange={(dayNight) => set({ dayNight })} />
            </Row>
            <Row label="Day length" note="Real minutes per in-game day">
              <Slider label="Day length" value={s.dayLength} min={4} max={60} step={2} onChange={(dayLength) => set({ dayLength })} format={(v) => `${v} min`} />
            </Row>
            <Row label="Time of day" note="Jump the clock">
              <Slider label="Time of day" value={clock} min={0} max={23.75} step={0.25} onChange={(h) => store.getState().requestTime(h)} format={formatClock} />
            </Row>
          </>
        )}
        {tab === "audio" && (
          <>
            <Row label="Master volume">
              <Slider label="Master volume" value={s.masterVolume} min={0} max={1} step={0.05} onChange={(masterVolume) => set({ masterVolume })} />
            </Row>
            <Row label="Effects">
              <Slider label="Effects volume" value={s.sfxVolume} min={0} max={1} step={0.05} onChange={(sfxVolume) => set({ sfxVolume })} />
            </Row>
            <Row label="Ambience">
              <Slider label="Ambience volume" value={s.ambientVolume} min={0} max={1} step={0.05} onChange={(ambientVolume) => set({ ambientVolume })} />
            </Row>
            <Row label="Mute all">
              <Toggle label="Mute all" value={s.muted} onChange={(muted) => set({ muted })} />
            </Row>
          </>
        )}
        {tab === "controls" && (
          <>
            <Row label="Mouse sensitivity">
              <Slider label="Mouse sensitivity" value={s.mouseSensitivity} min={0.3} max={2.5} step={0.1} onChange={(mouseSensitivity) => set({ mouseSensitivity })} format={(v) => `${v.toFixed(1)}×`} />
            </Row>
            <Row label="Invert vertical look">
              <Toggle label="Invert vertical look" value={s.invertY} onChange={(invertY) => set({ invertY })} />
            </Row>
          </>
        )}
      </div>

      <div className="mt-5">
        <MenuButton onClick={onBack} hint="Esc">
          Back
        </MenuButton>
      </div>
    </Panel>
  );
}
