// Rapier interaction groups: high 16 bits = memberships, low 16 bits = filter.

export const GROUP = {
  /** Buildings, ground, kerbs: everything the camera must not pass through. */
  solid: 1,
  /** Street furniture and trees: block the player, but the camera ignores them. */
  prop: 2,
  player: 4,
  /** Cars: solid to the player and each other, ignored by the camera. */
  vehicle: 8,
  /** Pedestrians: block the player and cars, ignored by the camera. */
  npc: 16,
} as const;

const groups = (membership: number, filter = 0xffff) => ((membership & 0xffff) << 16) | (filter & 0xffff);

export const SOLID_GROUPS = groups(GROUP.solid);
export const PROP_GROUPS = groups(GROUP.prop);
export const PLAYER_GROUPS = groups(GROUP.player);
export const VEHICLE_GROUPS = groups(GROUP.vehicle);
export const NPC_GROUPS = groups(GROUP.npc);
/** For scene queries that should only see solid world geometry. */
export const SOLID_QUERY = groups(0xffff, GROUP.solid);
