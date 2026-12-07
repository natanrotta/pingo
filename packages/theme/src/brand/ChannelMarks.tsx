import { useId, type SVGProps } from "react";

/** The WhatsApp mark on a 24×24 box (pingo-icons set). */
const WHATSAPP_PATH =
  "M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413Z";

/** The seal of the official API: a blue rosette with a check. Our own mark, not
 *  Meta's verification badge. */
const SEAL_BLUE = "#1E7BF2";
const WHATSAPP_GREEN_LOW = "#1FAF38";
const WHATSAPP_GREEN_HIGH = "#5FD86B";

/** Ids inside `url(#…)` must be unique per icon (a hidden icon would hide the
 *  others' defs) and may not carry the punctuation of `useId`. */
function useSvgId(prefix: string): string {
  return `${prefix}-${useId().replace(/\W/g, "")}`;
}

const SVG_BASE = {
  width: "1em",
  height: "1em",
  "aria-hidden": true,
  focusable: false,
} as const;

/**
 * The logos of the channels Pingo speaks through (WhatsApp, its official API,
 * Instagram): the full-color app tile, the one picture of a channel everywhere
 * in the product. They live with the mascot because they are artwork: the raw
 * hex values below are the brands' own colors, which the interface never uses
 * and which do not change with the theme. The app reads them only through
 * `@/shared/components/icons`.
 *
 * Same render contract as the other icons: 1em box, props spread onto the svg.
 */

/** The green tile with the white mark, shared by both WhatsApp tiles. */
function WhatsappTileBody({ id }: { id: string }) {
  return (
    <>
      <defs>
        <linearGradient id={`${id}-g`} x1="0" y1="1" x2="0" y2="0">
          <stop offset="0" stopColor={WHATSAPP_GREEN_LOW} />
          <stop offset="1" stopColor={WHATSAPP_GREEN_HIGH} />
        </linearGradient>
        <linearGradient id={`${id}-h`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#fff" stopOpacity=".28" />
          <stop offset=".5" stopColor="#fff" stopOpacity="0" />
        </linearGradient>
      </defs>
      <rect width="64" height="64" rx="16" fill={`url(#${id}-g)`} />
      <rect width="64" height="64" rx="16" fill={`url(#${id}-h)`} />
      <path
        fill="#fff"
        transform="translate(14 14) scale(1.5)"
        d={WHATSAPP_PATH}
      />
    </>
  );
}

/** WhatsApp app tile, full color. */
export function WhatsappTile(props: SVGProps<SVGSVGElement>) {
  const id = useSvgId("wa-tile");
  return (
    <svg viewBox="0 0 64 64" {...SVG_BASE} {...props}>
      <WhatsappTileBody id={id} />
    </svg>
  );
}

/** WhatsApp app tile with the official-API seal at the corner, full color.
 *  The seal is big on purpose: the tile is drawn at 14–18 px in the lists,
 *  where a small one reads as a dot. The tile shrinks to leave it room. */
export function WhatsappOfficialTile(props: SVGProps<SVGSVGElement>) {
  const id = useSvgId("wao-tile");
  return (
    <svg viewBox="0 0 72 72" {...SVG_BASE} {...props}>
      <g transform="scale(0.875)">
        <WhatsappTileBody id={id} />
      </g>
      <circle cx="52" cy="52" r="20" fill="#fff" />
      <polygon
        points="52.00,34.00 55.93,37.32 61.00,36.41 62.75,41.25 67.59,43.00 66.68,48.07 70.00,52.00 66.68,55.93 67.59,61.00 62.75,62.75 61.00,67.59 55.93,66.68 52.00,70.00 48.07,66.68 43.00,67.59 41.25,62.75 36.41,61.00 37.32,55.93 34.00,52.00 37.32,48.07 36.41,43.00 41.25,41.25 43.00,36.41 48.07,37.32"
        fill={SEAL_BLUE}
        stroke={SEAL_BLUE}
        strokeWidth="1.6"
        strokeLinejoin="round"
      />
      <path
        d="M45 52.4l4.8 4.8 9-9.6"
        fill="none"
        stroke="#fff"
        strokeWidth="4"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

/** Instagram app tile, full color (the brand's own gradient). */
export function InstagramTile(props: SVGProps<SVGSVGElement>) {
  const id = useSvgId("ig-tile");
  return (
    <svg viewBox="0 0 64 64" {...SVG_BASE} {...props}>
      <defs>
        <radialGradient id={`${id}-g`} cx="0.3" cy="1.07" r="1.3">
          <stop offset="0" stopColor="#FDF497" />
          <stop offset=".05" stopColor="#FDF497" />
          <stop offset=".45" stopColor="#FD5949" />
          <stop offset=".6" stopColor="#D6249F" />
          <stop offset=".9" stopColor="#285AEB" />
        </radialGradient>
        <linearGradient id={`${id}-h`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#fff" stopOpacity=".22" />
          <stop offset=".5" stopColor="#fff" stopOpacity="0" />
        </linearGradient>
      </defs>
      <rect width="64" height="64" rx="16" fill={`url(#${id}-g)`} />
      <rect width="64" height="64" rx="16" fill={`url(#${id}-h)`} />
      <rect
        x="15"
        y="15"
        width="34"
        height="34"
        rx="10"
        fill="none"
        stroke="#fff"
        strokeWidth="4"
      />
      <circle cx="32" cy="32" r="8" fill="none" stroke="#fff" strokeWidth="4" />
      <circle cx="41.8" cy="22.2" r="2.5" fill="#fff" />
    </svg>
  );
}

/** The blue of Meta's "Continue with Facebook" button, which Meta asks every
 *  login button to keep. It never follows the theme. */
export const FACEBOOK_BLUE = "#1877F2";
/** The same blue, pressed or under the pointer. */
export const FACEBOOK_BLUE_ACTIVE = "#166FE5";

/** The Facebook "f", in `currentColor`, for the login button. */
export function FacebookMark(props: SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 24 24" {...SVG_BASE} {...props}>
      <path
        fill="currentColor"
        d="M24 12.073C24 5.405 18.627 0 12 0S0 5.405 0 12.073C0 18.1 4.388 23.094 10.125 24v-8.437H7.078v-3.49h3.047V9.413c0-3.026 1.792-4.697 4.533-4.697 1.312 0 2.686.236 2.686.236v2.971H15.83c-1.491 0-1.956.931-1.956 1.886v2.264h3.328l-.532 3.49h-2.796V24C19.612 23.094 24 18.1 24 12.073Z"
      />
    </svg>
  );
}
