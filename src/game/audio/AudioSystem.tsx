import { useEffect, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import { useGameStoreApi } from "../stores/GameStoreProvider";
import { CITY, CITY_SIZE } from "../world/city/config";
import { generateLayout } from "../world/city/layout";
import { useGameWorld } from "../world/GameWorld";
import { exposeDebug } from "../debug/registry";
import { audio, type Surface } from "./AudioEngine";

/**
 * Turns game state into sound. Reads the world each frame (footsteps, engine,
 * impacts, ambience) and reacts to store changes (missions, money, dialogue,
 * mode). Holds no game logic of its own.
 */
export function AudioSystem() {
  const world = useGameWorld();
  const store = useGameStoreApi();
  const layout = useRef(generateLayout(CITY.seed));
  const last = useRef({ steps: 0, grounded: true, fallSpeed: 0, impact: 0 });

  // Store-driven sounds.
  useEffect(() => {
    const apply = () => {
      const st = store.getState().settings;
      audio.setVolumes({ master: st.masterVolume, sfx: st.sfxVolume, ambient: st.ambientVolume, muted: st.muted });
    };
    apply();
    return store.subscribe((s, prev) => {
      if (s.settings !== prev.settings) apply();
      if (s.paused !== prev.paused || s.started !== prev.started) audio.setSuspended(s.paused && s.started);
      if (s.mode !== prev.mode) audio.setEngine(s.mode === "driving");
      const m = s.mission;
      const pm = prev.mission;
      if (m && m.status === "briefing" && pm?.status !== "briefing") audio.play("briefing");
      if (m?.status === "active" && pm?.status === "active" && (m.progress?.current ?? 0) > (pm.progress?.current ?? 0)) {
        audio.play(m.type === "race" ? "checkpoint" : "pickup");
      }
      if (m?.status === "completed" && pm?.status !== "completed") audio.play("complete");
      if (m?.status === "failed" && pm?.status !== "failed") audio.play("fail");
      if (s.lastEarned && s.lastEarned !== prev.lastEarned) setTimeout(() => audio.play("cash"), 450);
      if (s.dialogue && (s.dialogue.npcId !== prev.dialogue?.npcId || s.dialogue.index !== prev.dialogue?.index)) audio.play("talk");
    });
  }, [store]);

  // Ambience keeps playing behind the main menu but stops when paused.
  useEffect(() => {
    const undebug = exposeDebug("audio", audio);
    return () => {
      undebug();
      audio.setEngine(false);
    };
  }, []);

  useFrame(() => {
    const d = world.time.state;
    const p = world.player.position;
    let busy = 0;
    for (const a of world.traffic?.agents ?? []) if (a.active && Math.hypot(a.x - p.x, a.z - p.z) < 60) busy++;
    audio.updateAmbience(d.night, Math.min(1, busy / 5));

    const l = last.current;
    const car = world.player.driving;
    if (car) {
      const c = car.controller;
      const speed = Math.abs(c.speed);
      const lateral = Math.abs(c.velocity.x * Math.cos(c.yaw) - c.velocity.z * Math.sin(c.yaw));
      const slide = Math.min(1, Math.max(0, lateral - 1.5) / 5 + (c.input.brake && speed > 5 ? 0.6 : 0));
      audio.updateEngine(speed, Math.max(0, c.input.throttle), slide);
      if (c.impact > 3 && c.impact > l.impact + 2) audio.impact(c.impact);
      l.impact = c.impact;
      return;
    }

    const av = world.player.avatar;
    if (!av) return;
    if (av.animator.steps !== l.steps) {
      l.steps = av.animator.steps;
      if (av.controller.grounded) {
        const speed = Math.hypot(av.controller.realized.x, av.controller.realized.z);
        audio.footstep(surfaceAt(p.x, p.y - 0.92, p.z, layout.current), speed > 6);
      }
    }
    // Landing thud after a real fall.
    if (!av.controller.grounded) l.fallSpeed = Math.min(l.fallSpeed, av.controller.velocity.y);
    if (av.controller.grounded && !l.grounded && l.fallSpeed < -7) audio.land(-l.fallSpeed);
    if (av.controller.grounded) l.fallSpeed = 0;
    l.grounded = av.controller.grounded;
  });

  return null;
}

/** What's underfoot: lawns/park/outskirts are grass, raised blocks are pavement. */
function surfaceAt(x: number, feetY: number, z: number, layout: ReturnType<typeof generateLayout>): Surface {
  if (Math.max(Math.abs(x), Math.abs(z)) > CITY_SIZE / 2 + CITY.sidewalk) return "grass";
  if (feetY < 0.1) return "road";
  for (const b of layout.blocks) {
    const r = b.inner;
    if (x > r.x0 && x < r.x1 && z > r.z0 && z < r.z1) {
      return b.district === "park" || b.district === "residential" ? "grass" : "sidewalk";
    }
  }
  return "sidewalk";
}
