/**
 * Keyboard + mouse state for the player, independent of React and rendering.
 * Movement keys use `KeyboardEvent.code` so WASD works on any keyboard layout.
 */
export class PlayerInput {
  /** When false, movement/jump/look are ignored (paused, menus). */
  enabled = false;
  onPauseKey?: () => void;
  onPointerLockChange?: (locked: boolean) => void;

  private keys = new Set<string>();
  private lookX = 0;
  private lookY = 0;
  private wheel = 0;
  private jumpQueued = false;
  private interactQueued = false;
  private pressed = new Set<string>();
  private dragging = false;
  private lockExitAt = 0;

  constructor(private readonly element: HTMLElement) {}

  get locked() {
    return document.pointerLockElement === this.element;
  }

  /** Camera-relative move axes: x = strafe right, z = forward. */
  axes(): { x: number; z: number } {
    if (!this.enabled) return { x: 0, z: 0 };
    const k = this.keys;
    const z = (k.has("KeyW") || k.has("ArrowUp") ? 1 : 0) - (k.has("KeyS") || k.has("ArrowDown") ? 1 : 0);
    const x = (k.has("KeyD") || k.has("ArrowRight") ? 1 : 0) - (k.has("KeyA") || k.has("ArrowLeft") ? 1 : 0);
    return { x, z };
  }

  get sprint() {
    return this.enabled && (this.keys.has("ShiftLeft") || this.keys.has("ShiftRight"));
  }

  /** Space held (vehicle brake). */
  get brakeHeld() {
    return this.enabled && this.keys.has("Space");
  }

  /** True once per E press. */
  consumeInteract(): boolean {
    const i = this.interactQueued;
    this.interactQueued = false;
    return i && this.enabled;
  }

  /** True once per press of a key (by `KeyboardEvent.code`). */
  consumePress(code: string): boolean {
    const p = this.pressed.delete(code);
    return p && this.enabled;
  }

  /** True once per Space press (edge-triggered, ignores key repeat). */
  consumeJump(): boolean {
    const j = this.jumpQueued;
    this.jumpQueued = false;
    return j && this.enabled;
  }

  consumeLook(): [number, number] {
    const d: [number, number] = [this.lookX, this.lookY];
    this.lookX = this.lookY = 0;
    return this.enabled ? d : [0, 0];
  }

  consumeWheel(): number {
    const w = this.wheel;
    this.wheel = 0;
    return this.enabled ? w : 0;
  }

  /** Drop held keys and queued actions, e.g. when pausing. */
  clear() {
    this.keys.clear();
    this.lookX = this.lookY = this.wheel = 0;
    this.jumpQueued = false;
    this.interactQueued = false;
    this.pressed.clear();
    this.dragging = false;
  }

  attach(): () => void {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code === "Escape") {
        // In pointer lock the browser consumes Esc to release the mouse and
        // pointerlockchange pauses; ignore a stray Esc from that same press.
        if (performance.now() - this.lockExitAt > 250) this.onPauseKey?.();
        return;
      }
      if (e.code === "Space" || e.code.startsWith("Arrow")) e.preventDefault();
      if (e.code === "Space" && !e.repeat) this.jumpQueued = true;
      if (e.code === "KeyE" && !e.repeat) this.interactQueued = true;
      if (!e.repeat) this.pressed.add(e.code);
      this.keys.add(e.code);
    };
    const onKeyUp = (e: KeyboardEvent) => this.keys.delete(e.code);
    const onBlur = () => this.clear();

    const onMouseDown = (e: MouseEvent) => {
      if (e.button !== 0) return;
      this.dragging = true;
      // Clicking the view while playing re-captures the mouse (e.g. after alt-tab).
      if (this.enabled && !this.locked) void requestPointerLock(this.element);
    };
    const onMouseUp = () => (this.dragging = false);
    const onMouseMove = (e: MouseEvent) => {
      // Captured mouse, or click-and-drag when pointer lock is unavailable.
      if (this.locked || (this.dragging && e.buttons & 1)) {
        this.lookX += e.movementX;
        this.lookY += e.movementY;
      }
    };
    const onWheel = (e: WheelEvent) => (this.wheel += e.deltaY);
    const onContextMenu = (e: Event) => e.preventDefault();
    const onLockChange = () => {
      if (!this.locked) this.lockExitAt = performance.now();
      this.onPointerLockChange?.(this.locked);
    };

    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    window.addEventListener("blur", onBlur);
    this.element.addEventListener("mousedown", onMouseDown);
    window.addEventListener("mouseup", onMouseUp);
    window.addEventListener("mousemove", onMouseMove);
    this.element.addEventListener("wheel", onWheel, { passive: true });
    this.element.addEventListener("contextmenu", onContextMenu);
    document.addEventListener("pointerlockchange", onLockChange);

    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
      window.removeEventListener("blur", onBlur);
      this.element.removeEventListener("mousedown", onMouseDown);
      window.removeEventListener("mouseup", onMouseUp);
      window.removeEventListener("mousemove", onMouseMove);
      this.element.removeEventListener("wheel", onWheel);
      this.element.removeEventListener("contextmenu", onContextMenu);
      document.removeEventListener("pointerlockchange", onLockChange);
      if (this.locked) document.exitPointerLock();
    };
  }
}

/** Ask for pointer lock; resolves false where unsupported or refused. */
export async function requestPointerLock(element: HTMLElement): Promise<boolean> {
  if (!element.requestPointerLock) return false;
  try {
    // Raw input where supported (no OS mouse acceleration); fall back if not.
    await element.requestPointerLock({ unadjustedMovement: true });
    return true;
  } catch {
    try {
      await element.requestPointerLock();
      return true;
    } catch {
      return false;
    }
  }
}
