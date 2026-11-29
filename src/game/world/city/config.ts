// City dimensions in metres. Changing `grid` grows the city; everything else
// (roads, props, districts) is derived from these numbers.

export const CITY = {
  seed: 20261128,
  /** Blocks per side. */
  grid: 5,
  /** Block size including its sidewalk ring. */
  block: 44,
  /** Asphalt width between blocks. */
  road: 12,
  sidewalk: 3.5,
  /** Height of the raised sidewalk / block surface. */
  curb: 0.2,
  /** Width of the green belt and tree line rendered around the city. */
  outskirts: 70,
} as const;

export const PITCH = CITY.block + CITY.road;
export const CITY_SIZE = CITY.grid * PITCH + CITY.road;
export const CITY_ORIGIN = -CITY_SIZE / 2;

/** Min x/z of block i along an axis. */
export const blockStart = (i: number) => CITY_ORIGIN + CITY.road + i * PITCH;
/** Centre line of road k (0..grid) along an axis. */
export const roadCenter = (k: number) => CITY_ORIGIN + CITY.road / 2 + k * PITCH;

/** Road index (along z) of the avenue the player spawns on. */
export const SPAWN_AVENUE = Math.floor(CITY.grid / 2) + 1;

/** Player spawn: middle of an avenue, looking north towards downtown. */
export const SPAWN = {
  position: [roadCenter(SPAWN_AVENUE), 1, blockStart(SPAWN_AVENUE) + CITY.block / 2] as [number, number, number],
  /** Camera yaw; 0 = camera south of the player, looking north (-z). */
  yaw: 0,
};
