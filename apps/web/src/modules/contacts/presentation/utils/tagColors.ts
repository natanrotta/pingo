import { TAG_COLORS, type TagColor } from "@pingo/shared-types";

/** The color a new tag starts with. */
export const DEFAULT_TAG_COLOR: TagColor = "blue";

/** The token of each key of the palette (`packages/theme`, `tag.*`). Written
 *  out, so the token contract sees every name. */
export const TAG_COLOR_TOKENS: Readonly<Record<TagColor, string>> = {
  blue: "tag.blue",
  sky: "tag.sky",
  teal: "tag.teal",
  green: "tag.green",
  purple: "tag.purple",
  pink: "tag.pink",
  red: "tag.red",
  gray: "tag.gray",
  indigo: "tag.indigo",
  petrol: "tag.petrol",
  mint: "tag.mint",
  lime: "tag.lime",
  violet: "tag.violet",
  fuchsia: "tag.fuchsia",
  wine: "tag.wine",
  slate: "tag.slate",
};

/** A color the API sent that this build does not know is drawn gray. */
export function tagColorToken(color: string): string {
  return (TAG_COLORS as readonly string[]).includes(color)
    ? TAG_COLOR_TOKENS[color as TagColor]
    : TAG_COLOR_TOKENS.gray;
}

/** The wash behind a tag's chip (`TagChip`): its color, faint, over whatever
 *  the chip sits on. Written out, like `TAG_COLOR_TOKENS`. */
export const TAG_TINTS: Readonly<Record<TagColor, string>> = {
  blue: "color-mix(in srgb, {colors.tag.blue} 14%, transparent)",
  sky: "color-mix(in srgb, {colors.tag.sky} 14%, transparent)",
  teal: "color-mix(in srgb, {colors.tag.teal} 14%, transparent)",
  green: "color-mix(in srgb, {colors.tag.green} 14%, transparent)",
  purple: "color-mix(in srgb, {colors.tag.purple} 14%, transparent)",
  pink: "color-mix(in srgb, {colors.tag.pink} 14%, transparent)",
  red: "color-mix(in srgb, {colors.tag.red} 14%, transparent)",
  gray: "color-mix(in srgb, {colors.tag.gray} 14%, transparent)",
  indigo: "color-mix(in srgb, {colors.tag.indigo} 14%, transparent)",
  petrol: "color-mix(in srgb, {colors.tag.petrol} 14%, transparent)",
  mint: "color-mix(in srgb, {colors.tag.mint} 14%, transparent)",
  lime: "color-mix(in srgb, {colors.tag.lime} 14%, transparent)",
  violet: "color-mix(in srgb, {colors.tag.violet} 14%, transparent)",
  fuchsia: "color-mix(in srgb, {colors.tag.fuchsia} 14%, transparent)",
  wine: "color-mix(in srgb, {colors.tag.wine} 14%, transparent)",
  slate: "color-mix(in srgb, {colors.tag.slate} 14%, transparent)",
};

/** The label of a tag's chip: its color, drawn toward the text so it reads
 *  (AA) on the wash in both modes. Written out, like `TAG_COLOR_TOKENS`. */
export const TAG_INKS: Readonly<Record<TagColor, string>> = {
  blue: "color-mix(in srgb, {colors.tag.blue} 78%, {colors.text.primary})",
  sky: "color-mix(in srgb, {colors.tag.sky} 78%, {colors.text.primary})",
  teal: "color-mix(in srgb, {colors.tag.teal} 78%, {colors.text.primary})",
  green: "color-mix(in srgb, {colors.tag.green} 78%, {colors.text.primary})",
  purple: "color-mix(in srgb, {colors.tag.purple} 78%, {colors.text.primary})",
  pink: "color-mix(in srgb, {colors.tag.pink} 78%, {colors.text.primary})",
  red: "color-mix(in srgb, {colors.tag.red} 78%, {colors.text.primary})",
  gray: "color-mix(in srgb, {colors.tag.gray} 78%, {colors.text.primary})",
  indigo: "color-mix(in srgb, {colors.tag.indigo} 78%, {colors.text.primary})",
  petrol: "color-mix(in srgb, {colors.tag.petrol} 78%, {colors.text.primary})",
  mint: "color-mix(in srgb, {colors.tag.mint} 78%, {colors.text.primary})",
  lime: "color-mix(in srgb, {colors.tag.lime} 78%, {colors.text.primary})",
  violet: "color-mix(in srgb, {colors.tag.violet} 78%, {colors.text.primary})",
  fuchsia:
    "color-mix(in srgb, {colors.tag.fuchsia} 78%, {colors.text.primary})",
  wine: "color-mix(in srgb, {colors.tag.wine} 78%, {colors.text.primary})",
  slate: "color-mix(in srgb, {colors.tag.slate} 78%, {colors.text.primary})",
};

/** The ink of a color; one this build does not know is gray. */
export function tagInk(color: string): string {
  return (TAG_COLORS as readonly string[]).includes(color)
    ? TAG_INKS[color as TagColor]
    : TAG_INKS.gray;
}

/** The wash of a color; one this build does not know is gray. */
export function tagTint(color: string): string {
  return (TAG_COLORS as readonly string[]).includes(color)
    ? TAG_TINTS[color as TagColor]
    : TAG_TINTS.gray;
}
