import { useEffect, useMemo, useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import {
  CapsuleCollider,
  RigidBody,
  useBeforePhysicsStep,
  useRapier,
  type RapierCollider,
  type RapierRigidBody,
} from "@react-three/rapier";
import { Quaternion, Vector3, type Group, type Mesh, type PerspectiveCamera } from "three";
import { exposeDebug } from "../../debug/registry";
import { PlayerInput } from "../../input/PlayerInput";
import { PLAYER_GROUPS, SOLID_QUERY } from "../../physics/groups";
import { RENDER } from "../../config";
import { clamp01, damp } from "../../core/math";
import { useGameStoreApi } from "../../stores/GameStoreProvider";
import { RIDE_HEIGHT, VEHICLE } from "../vehicle/config";
import { distanceToCarBody, distanceToVehicle, findEnterableVehicle, findExitSpot } from "../vehicle/interaction";
import { UPSET_LINES, UPSET_SHOUTS } from "../npc/npcData";
import type { TrafficAgent } from "../traffic/TrafficManager";
import { useGameWorld } from "../../world/GameWorld";
import type { Npc } from "../npc/NpcManager";
import { useVehicleRegistry, type VehicleHandle } from "../vehicle/registry";
import { BlobShadow } from "./BlobShadow";
import { CAMERA, FEET_OFFSET, PLAYER } from "./config";
import { PlayerAnimator } from "./PlayerAnimator";
import { PlayerController } from "./PlayerController";
import { applyPose, PlayerModel, useRig } from "./PlayerModel";
import { ThirdPersonCamera } from "./ThirdPersonCamera";

interface Systems {
  input: PlayerInput;
  controller: PlayerController;
  camera: ThirdPersonCamera;
  animator: PlayerAnimator;
}

const anchor = new Vector3();
const menuPos = new Vector3();
const menuLook = new Vector3(0, 32, 0);
const blendPos = new Vector3();
const blendQuat = new Quaternion();
/** Pose shown last frame (the gameplay camera overwrites camera.position first). */
const shownPos = new Vector3();
const shownQuat = new Quaternion();
const ease = (t: number) => t * t * (3 - 2 * t);
const DOWN = { x: 0, y: -1, z: 0 };

/**
 * Wiring only. Movement, camera and animation logic live in plain classes;
 * this component connects them to Rapier's fixed step, the render loop, the
 * game store and the voxel model.
 */
export function Player({ spawn, yaw }: { spawn: [number, number, number]; yaw: number }) {
  const { world, rapier } = useRapier();
  const gl = useThree((s) => s.gl);
  const camera = useThree((s) => s.camera) as PerspectiveCamera;
  const store = useGameStoreApi();
  const vehicles = useVehicleRegistry();
  const gameWorld = useGameWorld();

  const body = useRef<RapierRigidBody>(null);
  const collider = useRef<RapierCollider>(null);
  const bodyGroup = useRef<Group>(null);
  const shadow = useRef<Mesh>(null);
  const rig = useRig();
  const systems = useRef<Systems | null>(null);
  /** The car being driven, or null on foot. */
  const driving = useRef<VehicleHandle | null>(null);
  const footDistance = useRef<number>(CAMERA.distance);
  const noticeUntil = useRef(0);
  /** In the middle of taking an AI car (waiting for it to stop). */
  const taking = useRef<{ agent: TrafficAgent; t: number } | null>(null);
  const enteredAt = useRef(0);
  /** Main-menu orbit time, and the blend between menu orbit and gameplay camera. */
  const menuTime = useRef(0);
  const wasStarted = useRef(false);
  const blend = useRef<{ t: number; duration: number } | null>(null);
  const spawnVec = useMemo(() => new Vector3(...spawn), [spawn]);
  const ray = useMemo(() => new rapier.Ray({ x: 0, y: 0, z: 0 }, DOWN), [rapier]);

  useEffect(() => {
    if (!body.current || !collider.current) return;
    // Character faces away from the camera at spawn.
    const controller = new PlayerController(world, rapier, body.current, collider.current, spawnVec, yaw + Math.PI);
    const input = new PlayerInput(gl.domElement);
    const cam = new ThirdPersonCamera(world, rapier, collider.current, yaw);
    const s: Systems = { input, controller, camera: cam, animator: new PlayerAnimator() };
    systems.current = s;
    gameWorld.player.avatar = { controller, animator: s.animator };

    const setPaused = (paused: boolean) => {
      if (paused) input.clear();
      input.enabled = !paused;
    };
    setPaused(store.getState().paused);
    const unsubscribe = store.subscribe((state, prev) => {
      if (state.paused !== prev.paused) setPaused(state.paused);
    });
    // Esc pauses during play; menus handle Esc themselves (back / resume).
    input.onPauseKey = () => {
      const st = store.getState();
      if (st.started && !st.paused) st.setPaused(true);
    };
    input.onPointerLockChange = (locked) => {
      store.getState().setPointerLocked(locked);
      // Losing the captured mouse (Esc, alt-tab) pauses the game.
      if (!locked && !store.getState().paused) store.getState().setPaused(true);
    };
    const detach = input.attach();

    const onVisibility = () => {
      if (document.hidden) store.getState().setPaused(true);
    };
    document.addEventListener("visibilitychange", onVisibility);

    const undebug = [
      exposeDebug("player", {
        world,
        rapier,
        controller,
        camera: cam,
        input,
        get position() {
          const t = body.current!.translation();
          return { x: t.x, y: t.y, z: t.z };
        },
        get driving() {
          return driving.current?.id ?? null;
        },
        get taking() {
          return taking.current?.agent.id ?? null;
        },
        teleport: (x: number, y: number, z: number) => controller.teleport({ x, y, z }),
      }),
      exposeDebug("vehicles", vehicles),
    ];

    return () => {
      undebug.forEach((u) => u());
      document.removeEventListener("visibilitychange", onVisibility);
      unsubscribe();
      detach();
      controller.dispose();
      systems.current = null;
      gameWorld.player.avatar = null;
    };
  }, [world, rapier, gl, store, spawnVec, yaw, vehicles]);

  /**
   * What E would do right now on foot: talk to the nearest person, get into
   * the nearest parked car, or take the nearest (slow) AI-driven car.
   */
  const interactionTarget = (): { npc: Npc } | { car: VehicleHandle } | { traffic: TrafficAgent } | null => {
    const p = body.current!.translation();
    const npc = gameWorld.npcs?.nearestTalkable(p.x, p.z) ?? null;
    const car = findEnterableVehicle(vehicles, p);
    const traffic = gameWorld.traffic?.findTakeable(p) ?? null;
    const carD = car ? distanceToVehicle(car, p) : Infinity;
    const trafficD = traffic ? distanceToCarBody(traffic.x, traffic.z, traffic.yaw, p) : Infinity;
    const vehicle = carD <= trafficD ? (car ? { car } : null) : { traffic: traffic! };
    if (npc && (!vehicle || Math.hypot(npc.x - p.x, npc.z - p.z) <= Math.min(carD, trafficD) + 0.5)) return { npc };
    return vehicle;
  };

  /** The AI driver climbs out (kerb side) and becomes an upset pedestrian. */
  const ejectDriver = (agent: TrafficAgent) => {
    const side = VEHICLE.half[0] + 0.6;
    // Right-hand side of the car's heading: towards the kerb.
    const x = agent.x - Math.cos(agent.yaw) * side;
    const z = agent.z + Math.sin(agent.yaw) * side;
    const npc = gameWorld.npcs?.spawnDriver(x, z, gameWorld.player.position);
    if (npc) {
      noticeUntil.current = performance.now() + 2500;
      const shout = UPSET_SHOUTS[npc.id % UPSET_SHOUTS.length];
      store.getState().setPrompt(`${npc.identity.name}: “${shout}”`);
    }
  };

  const closeDialogue = () => {
    const d = store.getState().dialogue;
    if (d) gameWorld.npcs?.endTalk(d.npcId);
    gameWorld.player.talkingTo = null;
    store.getState().setDialogue(null);
  };

  const startDialogue = (s: Systems, npc: Npc) => {
    const p = body.current!.translation();
    gameWorld.npcs?.startTalk(npc.id);
    gameWorld.player.talkingTo = npc.id;
    s.controller.facing = Math.atan2(npc.x - p.x, npc.z - p.z);
    s.input.consumePress("KeyQ"); // ignore a stale Q from earlier
    const id = npc.identity;
    store.getState().setDialogue({
      npcId: npc.id,
      name: id.name,
      persona: npc.upset ? "Former driver" : id.persona,
      lines: npc.upset ? UPSET_LINES : id.lines,
      index: 0,
    });
  };

  const enter = (s: Systems, car: VehicleHandle) => {
    driving.current = car;
    car.controller.driven = true;
    car.controller.exitRequested = false;
    car.controller.wake();
    // The driver rides along hidden; their capsule must not collide with the car.
    collider.current!.setEnabled(false);
    s.controller.velocity.set(0, 0, 0);
    s.camera.exclude = car.controller.collider;
    footDistance.current = s.camera.distance;
    s.camera.distance = CAMERA.carDistance;
    s.camera.focusHeight = CAMERA.carFocusHeight;
    s.camera.idle = Infinity; // swing straight round behind the car
    enteredAt.current = performance.now();
    store.getState().setMode("driving");
  };

  const exit = (s: Systems, car: VehicleHandle) => {
    const spot = findExitSpot(car, FEET_OFFSET + 0.02, (p) => {
      if (s.controller.isOverlapping(p)) return false;
      ray.origin = p;
      return world.castRay(ray, FEET_OFFSET + 0.6, true, undefined, undefined, collider.current!) !== null;
    });
    car.controller.exitRequested = false;
    if (!spot) {
      noticeUntil.current = performance.now() + 2000;
      store.getState().setPrompt("No room to get out here");
      return;
    }
    s.controller.teleport(spot);
    s.controller.facing = car.controller.yaw;
    collider.current!.setEnabled(true);
    car.controller.driven = false;
    car.controller.input = { throttle: 0, steer: 0, brake: false };
    driving.current = null;
    s.camera.exclude = collider.current!;
    s.camera.distance = footDistance.current;
    s.camera.focusHeight = CAMERA.focusHeight;
    store.getState().setMode("onFoot");
    store.getState().setSpeedKmh(0);
  };

  /**
   * Main menu: a slow cinematic orbit around downtown. Switching between the
   * menu and gameplay blends smoothly from wherever the camera was.
   */
  const applyMenuCamera = (dt: number, started: boolean) => {
    if (started !== wasStarted.current) {
      wasStarted.current = started;
      blendPos.copy(shownPos);
      blendQuat.copy(shownQuat);
      blend.current = { t: 0, duration: started ? 2.4 : 1.6 };
    }
    if (!started) {
      menuTime.current += dt;
      const a = menuTime.current * 0.045 + 0.6;
      menuPos.set(Math.cos(a) * 165, 62 + Math.sin(menuTime.current * 0.12) * 10, Math.sin(a) * 165);
      camera.position.copy(menuPos);
      camera.lookAt(menuLook);
    }
    const b = blend.current;
    if (b) {
      b.t += dt;
      const k = ease(Math.min(1, b.t / b.duration));
      camera.position.lerpVectors(blendPos, camera.position, k);
      camera.quaternion.slerpQuaternions(blendQuat, camera.quaternion, k);
      if (k >= 1) blend.current = null;
    }
    shownPos.copy(camera.position);
    shownQuat.copy(camera.quaternion);
  };

  // Fixed-rate simulation, before every Rapier step.
  useBeforePhysicsStep((w) => {
    const s = systems.current;
    if (!s) return;
    const car = driving.current;

    // Publish where the player is for traffic, pedestrians and spawners.
    const here = car ? car.body.translation() : body.current!.translation();
    gameWorld.player.position.set(here.x, here.y, here.z);
    gameWorld.player.driving = car;

    // In conversation: frozen in place (gravity still applies).
    const talk = store.getState().dialogue;
    if (talk) {
      const npc = gameWorld.npcs?.npcs[talk.npcId];
      const tooFar = !npc?.active || Math.hypot(npc.x - here.x, npc.z - here.z) > 4;
      if (s.input.consumePress("KeyQ") || tooFar) closeDialogue();
      else if (s.input.consumeInteract()) {
        if (talk.index < talk.lines.length - 1) store.getState().setDialogue({ ...talk, index: talk.index + 1 });
        else closeDialogue();
      }
      s.input.consumeJump();
      s.controller.step(w.timestep, { x: 0, z: 0, sprint: false, jump: false }, s.camera.yaw);
      return;
    }
    // Mission briefing / result panels own E (start, replay) and Q (decline, close).
    const missions = gameWorld.missions;
    const panel = missions?.panel ?? null;
    if (missions && panel) {
      if (s.input.consumeInteract()) missions.confirm();
      else if (s.input.consumePress("KeyQ")) missions.dismiss();
      if (panel === "briefing") {
        // Hold still while reading the briefing.
        s.input.consumeJump();
        if (car) car.controller.input = { throttle: 0, steer: 0, brake: true };
        else s.controller.step(w.timestep, { x: 0, z: 0, sprint: false, jump: false }, s.camera.yaw);
        return;
      }
    }
    s.input.consumePress("KeyQ");

    // Taking an AI car: wait beside it while the driver pulls up, then swap.
    const take = taking.current;
    if (take) {
      take.t += w.timestep;
      const a = take.agent;
      const near = a.active && !a.takenOver && distanceToCarBody(a.x, a.z, a.yaw, here) < VEHICLE.takeReach + 1.5;
      if (!near || take.t > 2.5) {
        a.yielding = false; // it got away, or we walked off
        taking.current = null;
      } else if (Math.abs(a.speed) < 0.3 && take.t > 0.25) {
        taking.current = null;
        const handle = gameWorld.traffic?.takeOver(a);
        if (handle) {
          ejectDriver(a);
          enter(s, handle);
          return;
        }
        a.yielding = false;
      }
      s.input.consumeInteract();
      s.input.consumeJump();
      s.controller.step(w.timestep, { x: 0, z: 0, sprint: false, jump: false }, s.camera.yaw);
      return;
    }

    if (s.input.consumeInteract()) {
      if (car) {
        car.controller.exitRequested = true; // brakes, then we get out below
      } else if (s.controller.grounded) {
        const target = interactionTarget();
        if (target && "npc" in target) {
          startDialogue(s, target.npc);
          return;
        }
        if (target && "car" in target) {
          enter(s, target.car);
          return;
        }
        if (target && "traffic" in target) {
          target.traffic.yielding = true;
          taking.current = { agent: target.traffic, t: 0 };
          s.controller.facing = Math.atan2(target.traffic.x - here.x, target.traffic.z - here.z);
          return;
        }
      }
    }

    if (car) {
      s.input.consumeJump(); // Space is the brake in a car
      const { x, z } = s.input.axes();
      car.controller.input = { throttle: z, steer: x, brake: s.input.brakeHeld };
      if (car.controller.exitRequested && Math.abs(car.controller.speed) < VEHICLE.exitSpeed) exit(s, car);
      return;
    }

    const { x, z } = s.input.axes();
    s.controller.step(w.timestep, { x, z, sprint: s.input.sprint, jump: s.input.consumeJump() }, s.camera.yaw);
  });

  // Per-frame presentation. Physics runs at a lower useFrame priority, so the
  // bodies already hold this frame's interpolated transforms.
  useFrame((_, delta) => {
    const s = systems.current;
    if (!s || !bodyGroup.current) return;
    const dt = Math.min(delta, 0.1);
    const state = store.getState();
    const car = driving.current;

    const [dx, dy] = s.input.consumeLook();
    const sens = state.settings.mouseSensitivity;
    s.camera.look(dx * sens, dy * sens * (state.settings.invertY ? -1 : 1));
    s.camera.zoom(s.input.consumeWheel());

    let fov: number = RENDER.fov;
    if (car) {
      car.object.getWorldPosition(anchor);
      anchor.y -= RIDE_HEIGHT;
      // Chase cam: swings behind the car on entry, then recentres while
      // moving whenever the mouse is left alone (parked, you can look around).
      const speed = Math.abs(car.controller.speed);
      const justEntered = performance.now() - enteredAt.current < 2000;
      if (speed > 1 || justEntered) s.camera.follow(car.controller.yaw + Math.PI, justEntered ? 5 : 2.5, dt);
      fov += CAMERA.carFovBoost * clamp01(speed / VEHICLE.maxSpeed);
      state.setSpeedKmh(Math.round(speed * 3.6));
    } else {
      bodyGroup.current.getWorldPosition(anchor);
      anchor.y -= FEET_OFFSET;
    }
    if (Math.abs(camera.fov - fov) > 0.01) {
      camera.fov = damp(camera.fov, fov, 4, dt);
      camera.updateProjectionMatrix();
    }
    s.camera.update(dt, anchor, camera);
    applyMenuCamera(dt, state.started);

    if (!state.paused && !car) {
      const c = s.controller;
      s.animator.update(dt, {
        locomotion: c.locomotion,
        horizontalSpeed: Math.hypot(c.realized.x, c.realized.z),
        verticalSpeed: c.velocity.y,
      });
    }
    // Hidden while driving, or if the camera is pushed right up against it.
    applyPose(rig.current, s.animator.pose, s.controller.facing, !car && s.camera.current > 0.9);

    // Context prompt.
    if (performance.now() > noticeUntil.current) {
      let prompt: string | null = null;
      if (car) prompt = car.controller.exitRequested ? "Stopping…" : (gameWorld.missions?.hint ?? null);
      else if (!state.dialogue && !gameWorld.missions?.panel) {
        const target = interactionTarget();
        if (taking.current) prompt = null;
        else if (!target && gameWorld.missions?.hint) prompt = gameWorld.missions.hint;
        else if (target) {
          prompt =
            "npc" in target
              ? `Press E to talk to ${target.npc.identity.name}`
              : "traffic" in target
                ? "Press E to take car"
                : "Press E to drive";
        }
      }
      state.setPrompt(prompt);
    }

    // Contact shadow on whatever solid surface is below.
    const blob = shadow.current;
    if (blob) {
      blob.visible = false;
      if (!car) {
        ray.origin = { x: anchor.x, y: anchor.y + 0.5, z: anchor.z };
        const hit = world.castRay(ray, 8, true, undefined, SOLID_QUERY, collider.current ?? undefined);
        if (hit) {
          const height = hit.timeOfImpact - 0.5;
          blob.visible = true;
          blob.position.set(anchor.x, anchor.y + 0.5 - hit.timeOfImpact + 0.03, anchor.z);
          blob.scale.setScalar(Math.max(0.5, 1 - height * 0.15));
          (blob.material as { opacity: number }).opacity = Math.max(0.2, 1 - height * 0.25);
        }
      }
    }
  });

  return (
    <>
      <RigidBody
        ref={body}
        type="kinematicPosition"
        colliders={false}
        position={spawn}
        enabledRotations={[false, false, false]}
      >
        <CapsuleCollider ref={collider} args={[PLAYER.halfHeight, PLAYER.radius]} collisionGroups={PLAYER_GROUPS} />
        <group ref={bodyGroup}>
          <group position={[0, -FEET_OFFSET, 0]}>
            <PlayerModel rig={rig} />
          </group>
        </group>
      </RigidBody>
      <BlobShadow ref={shadow} />
    </>
  );
}
