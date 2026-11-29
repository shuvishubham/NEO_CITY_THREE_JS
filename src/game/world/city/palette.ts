import { rgb, type RGB } from "../../core/MeshBuilder";

// One cohesive palette for the whole city: warm sun-baked masonry, muted
// teal/slate accents, deep glass, and a few saturated neon signs for night.

export const PALETTE = {
  asphalt: rgb("#34363b"),
  asphaltPatch: rgb("#2b2d31"),
  asphaltWorn: rgb("#3d3f44"),
  sidewalk: rgb("#a8a49c"),
  curb: rgb("#c9c4ba"),
  plaza: rgb("#bdb4a5"),
  plazaAccent: rgb("#9d8f7c"),
  lawn: rgb("#6c9a4c"),
  grass: rgb("#7a9656"),
  soil: rgb("#4a3a2c"),
  path: rgb("#cbbfa8"),
  markingWhite: rgb("#e9e6de"),
  markingYellow: rgb("#e2b33c"),

  masonry: [
    rgb("#d8c7a8"), // sandstone
    rgb("#c8826a"), // terracotta
    rgb("#e5d9c3"), // cream
    rgb("#9fb4b0"), // sage
    rgb("#7d93a8"), // slate blue
    rgb("#b9645a"), // brick
    rgb("#e3b779"), // ochre
  ] as RGB[],
  concrete: [rgb("#cfc9bf"), rgb("#b7b2aa"), rgb("#d9d2c4"), rgb("#a9a49b")] as RGB[],
  towerFrame: [rgb("#dcd8d0"), rgb("#3e4753"), rgb("#c3c9cf"), rgb("#8f7c68"), rgb("#2f5660")] as RGB[],
  glass: [rgb("#2a3d52"), rgb("#1f3b48"), rgb("#33475e"), rgb("#294a55"), rgb("#3a4a63")] as RGB[],
  trim: rgb("#f1ece2"),
  darkTrim: rgb("#3b3f45"),
  roof: rgb("#7b7770"),
  roofDark: rgb("#5d5a55"),
  roofs: [rgb("#7b7770"), rgb("#5d5a55"), rgb("#8f857a"), rgb("#6b6f73"), rgb("#6a8257")] as RGB[],
  metal: rgb("#3a3f47"),
  wood: rgb("#8b5d3c"),
  door: rgb("#4b3426"),
  awnings: [rgb("#d9644a"), rgb("#2a8c82"), rgb("#e3b23c"), rgb("#2f5d7c"), rgb("#9b4a6b")] as RGB[],
  foliage: [rgb("#4f7d3a"), rgb("#5f8f42"), rgb("#3f6b35"), rgb("#6f9c4a"), rgb("#4a7444")] as RGB[],
  autumn: [rgb("#c9853a"), rgb("#b8662f")] as RGB[],
  trunk: rgb("#6b4a32"),
  hydrant: rgb("#c23b2c"),
  water: rgb("#3d7ea6"),

  // Emissive colours. Lamps, neon and signals exceed 1 so they bloom; windows
  // stay near the threshold so in daylight they read as warm interiors, not white tiles.
  windowLit: [rgb("#ffbf6e", 1.05), rgb("#ffd08f", 0.95), rgb("#ffb35c", 1.15), rgb("#bfe0ff", 0.9)] as RGB[],
  lobby: rgb("#ffd29a", 0.95),
  lamp: rgb("#ffd9a0", 3),
  neon: [rgb("#22e3f0", 2.4), rgb("#ff4fb4", 2.4), rgb("#ffc43d", 2.2), rgb("#8f7bff", 2.4)] as RGB[],
  beacon: rgb("#ff3b30", 3),
  signalRed: rgb("#ff3b30", 2.6),
  signalGreen: rgb("#3bff8a", 2.4),
  signalAmber: rgb("#ffb020", 2.4),
};
