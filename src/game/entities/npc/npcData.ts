import type { Rng } from "../../core/rng";

// Generated identities for pedestrians. All original content.

const FIRST = [
  "Mara", "Theo", "Ines", "Kofi", "Lena", "Ravi", "Juno", "Sol", "Dax", "Priya",
  "Omar", "Yuki", "Nell", "Arlo", "Zara", "Bo", "Tamsin", "Elio", "Wren", "Idris",
  "Noor", "Felix", "Ada", "Kai", "Rosa", "Milo", "Hana", "Luca", "Esme", "Tobi",
];

const SKIN = ["#f1c7a5", "#e0a982", "#c98d66", "#a86b48", "#8a5236", "#5e3a26"];
const HAIR = ["#1d1814", "#3b2a1f", "#6b4a2f", "#a87a45", "#d8c08a", "#8c8c8c", "#5a2e2a", "#2a3550"];
const SHIRT = ["#d8423a", "#2a8c82", "#e3b23c", "#e9e6de", "#2f4f7c", "#7a3e8e", "#4f7d3a", "#ef8a5b", "#3d3f45", "#9fb4b0"];
const PANTS = ["#2c3340", "#3b3f45", "#4a5a7a", "#6b5a45", "#24262b", "#8a7f6c"];

/** What people talk about, grouped so each person stays in character. */
const PERSONAS: { tag: string; lines: string[] }[] = [
  {
    tag: "Commuter",
    lines: [
      "Can't stop, my shift starts in ten minutes.",
      "The lights on the avenue are timed. Catch one green, you catch them all.",
      "Rush hour here is mostly people pretending not to be in a hurry.",
      "If you see a yellow hatchback double-parked, that's my boss. Don't tell him.",
    ],
  },
  {
    tag: "Tourist",
    lines: [
      "Is that tower in the middle the one on all the postcards?",
      "Everything here is so... square. In a good way!",
      "I've walked around the park twice looking for the fountain. It's right there, isn't it.",
      "Do you know a good place to eat near the plaza?",
    ],
  },
  {
    tag: "Local",
    lines: [
      "Born and raised on this block. Watched half these buildings go up.",
      "Best view in the city is from the park benches at sunset.",
      "They repaint the crossings every spring. Never lasts.",
      "Watch the corner by the big intersection, people drive like it's a race.",
    ],
  },
  {
    tag: "Courier",
    lines: [
      "Nice backpack. You on deliveries too?",
      "Shortcut tip: the alleys between the towers. Nobody uses them.",
      "Sprinting beats waiting for the lights, most days.",
      "Downtown pays better, the suburbs are friendlier.",
    ],
  },
  {
    tag: "Dreamer",
    lines: [
      "Someday I'll have an office on the top floor of one of those towers.",
      "Ever notice how the windows light up one by one in the evening?",
      "I'm writing a song about this street. It has a lot of verses about traffic.",
      "This city feels like it was built from blocks. I love that.",
    ],
  },
];

export interface NpcIdentity {
  name: string;
  persona: string;
  lines: string[];
  skin: string;
  hair: string;
  shirt: string;
  pants: string;
  /** Body scale (height variety). */
  scale: number;
  walkSpeed: number;
}

export function createIdentity(rng: Rng): NpcIdentity {
  const persona = rng.pick(PERSONAS);
  // Three lines in a stable, shuffled order.
  const pool = [...persona.lines];
  const lines: string[] = [];
  while (lines.length < 3 && pool.length) lines.push(pool.splice(rng.int(0, pool.length - 1), 1)[0]);
  return {
    name: rng.pick(FIRST),
    persona: persona.tag,
    lines,
    skin: rng.pick(SKIN),
    hair: rng.pick(HAIR),
    shirt: rng.pick(SHIRT),
    pants: rng.pick(PANTS),
    scale: rng.range(0.9, 1.06),
    walkSpeed: rng.range(1.15, 1.6),
  };
}

/** What a driver says after the player takes their car. */
export const UPSET_LINES = [
  "Hey! That was my car! I was literally driving it!",
  "Unbelievable. I only just got the seats the way I like them.",
  "If you're keeping it, the left indicator sticks. Good luck.",
];

/** Shouted as they climb out. */
export const UPSET_SHOUTS = ["Hey! That's my car!", "Seriously?!", "I was using that!", "Not again…"];
