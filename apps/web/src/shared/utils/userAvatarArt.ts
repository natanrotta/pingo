import { isUserAvatarRef, USER_AVATAR_REFS } from "@pingo/shared-types";

/** How many pairs of ground and ink the theme has (`userAvatar.0` to `.11`). */
export const USER_AVATAR_PALETTE_COUNT = 12;

export interface UserAvatarArt {
  /** The outline, on a 64 by 64 canvas; it also clips the pattern. */
  shape: string;
  /** The pattern drawn over the ground, as one stroked path. */
  pattern: string;
  patternWidth: number;
  patternCap: "butt" | "round";
  /** The two eyes and their pupils, each as one path. */
  eyes: string;
  pupils: string;
  /** The tokens of the ground and of the pattern's ink. */
  ground: string;
  ink: string;
}

const CENTER = 32;
const SHAPE_COUNT = 6;
const PATTERN_COUNT = 5;

/** A seeded generator: the same ref always draws the same avatar. */
function seeded(seed: string): () => number {
  let hash = 2166136261;
  for (let index = 0; index < seed.length; index++) {
    hash ^= seed.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return () => {
    hash += 0x6d2b79f5;
    let mixed = hash;
    mixed = Math.imul(mixed ^ (mixed >>> 15), mixed | 1);
    mixed ^= mixed + Math.imul(mixed ^ (mixed >>> 7), mixed | 61);
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296;
  };
}

/** A closed outline from a radius per angle, around the centre. */
function polar(
  radius: (angle: number, index: number) => number,
  points: number,
): string {
  const path: string[] = [];
  for (let index = 0; index < points; index++) {
    const angle = (index / points) * Math.PI * 2;
    const r = radius(angle, index);
    path.push(
      `${(CENTER + Math.cos(angle) * r).toFixed(1)} ${(CENTER + Math.sin(angle) * r).toFixed(1)}`,
    );
  }
  return `M${path.join("L")}Z`;
}

function circle(cx: number, cy: number, r: number): string {
  const radius = r.toFixed(1);
  return `M${(cx - r).toFixed(1)} ${cy.toFixed(1)}a${radius} ${radius} 0 1 0 ${(2 * r).toFixed(1)} 0a${radius} ${radius} 0 1 0 ${(-2 * r).toFixed(1)} 0Z`;
}

function shapeOf(kind: number, phase: number, random: () => number): string {
  switch (kind) {
    case 0: // a soft blob
      return polar(
        (a) => 26 + 3 * Math.sin(3 * a + phase) + 2 * Math.cos(5 * a),
        64,
      );
    case 1: // a ragged star
      return polar((_, i) => (i % 2 ? 19 : 29) + random() * 2, 28);
    case 2: // a flower
      return polar((a) => 25 + 4 * Math.sin(6 * a + phase), 72);
    case 3: // a tilted, rounded square
      return polar(
        (a) =>
          (27 /
            Math.max(
              Math.abs(Math.cos(a - phase / 6)),
              Math.abs(Math.sin(a - phase / 6)),
            )) *
            0.86 +
          Math.sin(4 * a) * 1.5,
        64,
      );
    case 4: // a seal
      return polar((_, i) => (i % 2 ? 23 : 29), 18);
    default: // a bean
      return polar(
        (a) => 26 + 5 * Math.sin(2 * a + phase) * Math.cos(3 * a),
        64,
      );
  }
}

function patternOf(
  kind: number,
  random: () => number,
): Pick<UserAvatarArt, "pattern" | "patternWidth" | "patternCap"> {
  let pattern = "";
  switch (kind) {
    case 0: // diagonal stripes
      for (let x = -64; x < 128; x += 9) pattern += `M${x} 0L${x + 64} 64`;
      return { pattern, patternWidth: 4, patternCap: "butt" };
    case 1: {
      // arches from a bottom corner
      const cx = random() < 0.5 ? 10 : 54;
      for (let r = 8; r < 70; r += 9) {
        pattern += `M${cx - r} 64A${r} ${r} 0 0 1 ${cx + r} 64`;
      }
      return { pattern, patternWidth: 4, patternCap: "butt" };
    }
    case 2: // dots
      for (let y = 8; y < 64; y += 10) {
        for (let x = (y / 10) % 2 ? 6 : 11; x < 64; x += 10) {
          pattern += `M${x} ${y}h0`;
        }
      }
      return { pattern, patternWidth: 5, patternCap: "round" };
    case 3: // zigzags
      for (let y = 6; y < 70; y += 11) {
        pattern += `M0 ${y}`;
        for (let x = 0; x < 64; x += 8) {
          pattern += `L${x + 4} ${y - 4}L${x + 8} ${y}`;
        }
      }
      return { pattern, patternWidth: 3, patternCap: "butt" };
    default: // rings
      for (let r = 6; r < 40; r += 8) {
        pattern += `M${CENTER - r} 32A${r} ${r} 0 1 1 ${CENTER + r} 32A${r} ${r} 0 1 1 ${CENTER - r} 32`;
      }
      return { pattern, patternWidth: 3.5, patternCap: "butt" };
  }
}

function draw(ref: string, index: number): UserAvatarArt {
  const random = seeded(ref);
  const phase = random() * 6.28;
  // By the index, not by chance: neighbours in the gallery never share a
  // shape, a pattern or a pair of colours.
  const palette = index % USER_AVATAR_PALETTE_COUNT;
  const shape = shapeOf(index % SHAPE_COUNT, phase, random);
  const pattern = patternOf(
    (index + Math.floor(index / SHAPE_COUNT)) % PATTERN_COUNT,
    random,
  );

  const eye = 6 + random() * 2.5;
  const y = 22 + random() * 10;
  const x = 24 + random() * 12 - eye;
  const gap = eye * 2 + 1;
  const lookX = (random() - 0.5) * 3.2;
  const lookY = (random() - 0.2) * 2.4;
  const pupil = eye * 0.55;

  return {
    shape,
    ...pattern,
    eyes: circle(x, y, eye) + circle(x + gap, y - 1, eye),
    pupils:
      circle(x + lookX, y + lookY, pupil) +
      circle(x + gap + lookX, y - 1 + lookY, pupil),
    // Not `.base`: Chakra reads that key as a breakpoint.
    ground: `userAvatar.${palette}.ground`,
    ink: `userAvatar.${palette}.ink`,
  };
}

const ART = new Map<string, UserAvatarArt>(
  USER_AVATAR_REFS.map((ref, index) => [ref, draw(ref, index)]),
);

/**
 * The drawing of a user's avatar: a shape, a pattern clipped to it and two
 * round eyes. It is the user's own style: never a contact's illustration, nor
 * an agent's eyes on a plain circle. `null` for a ref out of `USER_AVATAR_REFS`.
 */
export function userAvatarArt(ref?: string | null): UserAvatarArt | null {
  return isUserAvatarRef(ref) ? (ART.get(ref) ?? null) : null;
}
