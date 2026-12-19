import { useId, useRef } from "react";
import { Box } from "@chakra-ui/react";
import { keyframes } from "@emotion/react";
import { useMascotGaze } from "./mascotGaze";
import { useIdleQuirk } from "./mascotQuirks";
import { LID_CLOSED, PINGO_QUIRKS, pingoQuirkCss, type PingoQuirk } from "./pingoQuirks";

/**
 * Pingo, the face of the product: a penguin in high-tops and a backwards
 * snapback, whose eyes follow the cursor. ONE component draws him
 * everywhere, from the logo tile to the sign-in screen.
 *
 * The 3D read comes entirely from gradients, so it is the same picture at 28px
 * and at 200px. SVG, not WebGL: a 3D engine would weigh more than the screens
 * it decorates.
 *
 * The raw hex values, his orange beak, feet and eyes included, are the gradient
 * stops of an illustration. The interface itself never uses them.
 *
 * `apps/web` dedupes `@chakra-ui/react` and `@emotion/react`: this file sits
 * outside the app, and a second copy of either would render the `Box` without
 * the app's Chakra context.
 *
 * The static icon (favicon and e-mails) is generated from the `face` crop by
 * `apps/web/src/shared/components/ui/pingoIcon.spec.tsx`.
 */

export type PingoState = "idle" | "thinking" | "speaking" | "happy";
export type PingoSize = "xs" | "sm" | "md" | "lg" | "xl";

export interface PingoMascotProps {
  /** A step on the scale, or exact pixels when a layout truly needs one. */
  size?: PingoSize | number;
  state?: PingoState;
  /** `face` frames the head: below about 40px, the whole body is too small to read. */
  crop?: "full" | "face";
  /** Off: same character, eyes centered, nothing moving and no pointer tracking. */
  animated?: boolean;
  /**
   * What he does on his own while idle (`./pingoQuirks`). `auto` plays a random
   * quirk every few seconds and dozes off once the mouse and keyboard rest; a quirk
   * name loops that one (the Style guide); `none` keeps only the float.
   */
  quirk?: PingoQuirk | "sleepy" | "auto" | "none";
}

const SIZES: Record<PingoSize, number> = { xs: 20, sm: 28, md: 44, lg: 96, xl: 160 };

const VIEW_BOX = { full: "0 0 100 100", face: "8 -5 72 72" } as const;
/** Where the eyes sit, as a fraction of each frame's height. */
const EYE_LINE = { full: 0.27, face: 0.61 } as const;

/** How far the eyes travel toward the cursor, in viewBox units. */
const GAZE_REACH = 2.6;
/** The cheeks follow the eyes at a fraction of their travel: the parallax is the depth. */
const FACE_PARALLAX = 0.45;
/** Pixels from the mascot at which the eyes are fully turned. */
const GAZE_FULL_AT = 160;

/** Seconds per loop of the body motion: each state must read at a glance. */
const BODY_SECONDS: Record<PingoState, number> = {
  idle: 3.6,
  thinking: 2.2,
  speaking: 0.9,
  happy: 0.8,
};
const BLINK = 5.2;
const GLINT = 1.6;

const float = keyframes`
  0%, 100% { transform: translateY(0); }
  50%      { transform: translateY(-2px); }
`;
const bounce = keyframes`
  0%, 100% { transform: translateY(0) scale(1, 1); }
  30%      { transform: translateY(-3px) scale(0.97, 1.03); }
  60%      { transform: translateY(0) scale(1.03, 0.97); }
`;
const hop = keyframes`
  0%, 100% { transform: translateY(0) scale(1.04, 0.96); }
  15%      { transform: translateY(0) scale(1, 1); }
  45%      { transform: translateY(-7px) scale(0.97, 1.04); }
  75%      { transform: translateY(0) scale(1, 1); }
`;
const flapLeft = keyframes`
  0%, 100% { transform: rotate(110deg); }
  50%      { transform: rotate(162deg); }
`;
const flapRight = keyframes`
  0%, 100% { transform: rotate(0deg); }
  50%      { transform: rotate(-44deg); }
`;
const blink = keyframes`
  0%, 92%, 100% { transform: translateY(0); }
  95%           { transform: translateY(${LID_CLOSED}px); }
`;
const wiggle = keyframes`
  0%, 100% { transform: rotate(0deg); }
  25%      { transform: rotate(-4deg); }
  75%      { transform: rotate(4deg); }
`;
const talk = keyframes`
  0%, 100% { transform: translateY(0); }
  50%      { transform: translateY(2.4px); }
`;
const glint = keyframes`
  0%        { transform: translateX(-14px); }
  70%, 100% { transform: translateX(16px); }
`;

export function PingoMascot({
  size = "lg",
  state = "idle",
  crop = "full",
  animated = true,
  quirk = "auto",
}: PingoMascotProps) {
  const px = typeof size === "number" ? size : SIZES[size];
  const seconds = BODY_SECONDS[state];
  // `useId` output carries characters a `url(#…)` reference can't hold.
  const uid = `p${useId().replace(/[^a-zA-Z0-9_-]/g, "")}`;
  const ref = (name: string) => `url(#${uid}-${name})`;

  const rootRef = useRef<HTMLDivElement>(null);
  const faceRef = useRef<SVGGElement>(null);
  const eyesRef = useRef<SVGGElement>(null);

  useMascotGaze({
    rootRef,
    faceRef,
    eyesRef,
    animated,
    reach: GAZE_REACH,
    parallax: FACE_PARALLAX,
    fullAt: GAZE_FULL_AT,
    eyeLine: EYE_LINE[crop],
  });
  const active = useIdleQuirk({
    enabled: animated && state === "idle",
    quirk,
    quirks: PINGO_QUIRKS,
  });

  const loop = (name: string, duration = seconds) =>
    animated ? `${name} ${duration}s ease-in-out infinite` : "none";
  const bodyMotion = { idle: float, thinking: float, speaking: bounce, happy: hop }[state];
  const isHappy = state === "happy";

  return (
    <Box
      ref={rootRef}
      display="inline-flex"
      position="relative"
      flexShrink={0}
      width={`${px}px`}
      height={`${px}px`}
      data-mascot-size={px}
      data-mascot-state={state}
      data-mascot-animated={animated}
      data-mascot-quirk={active ?? "none"}
      css={{
        "& [data-part]": { transformBox: "fill-box", transformOrigin: "center" },
        "& [data-part='body']": { transformOrigin: "50% 100%", animation: loop(bodyMotion) },
        "& [data-part='pose'], & [data-part='cap']": { transformOrigin: "50% 100%" },
        "& [data-part='cap']": {
          animation: state === "speaking" || isHappy ? loop(wiggle) : "none",
        },
        // Flippers pivot at the shoulder.
        "& [data-part='flipper-left']": {
          transformOrigin: "14% 29%",
          animation: isHappy ? loop(flapLeft) : "none",
        },
        "& [data-part='flipper-right']": {
          transformOrigin: "61% 17%",
          animation: isHappy ? loop(flapRight) : "none",
        },
        "& [data-part='lid-left'], & [data-part='lid-right']": { animation: loop(blink, BLINK) },
        "& [data-part='beak-lower']": {
          animation: state === "speaking" ? loop(talk, seconds / 2) : "none",
        },
        // Under reduced motion the glint stops but stays lit, so `thinking` is
        // still legible without any movement.
        "& [data-part='glint']": {
          opacity: state === "thinking" ? 0.75 : 0,
          animation: state === "thinking" ? loop(glint, GLINT) : "none",
        },
        "& [data-part='face'], & [data-part='eyes']": {
          transition: "transform 0.25s cubic-bezier(0.2, 0.8, 0.2, 1)",
        },
        // A frozen mark carries no quirk rules at all, not even inactive ones.
        ...(animated ? pingoQuirkCss() : {}),
        // One switch for the whole character: someone who asked the OS to calm
        // motion down gets him fully drawn and completely still.
        "@media (prefers-reduced-motion: reduce)": {
          "& *": { animation: "none !important", transition: "none !important" },
        },
      }}
    >
      <svg
        viewBox={VIEW_BOX[crop]}
        width="100%"
        height="100%"
        overflow={crop === "full" ? "visible" : "hidden"}
        aria-hidden="true"
      >
        <Paints uid={uid} />

        {/* Contact shadow: what puts him ON the page, not over it. */}
        {crop === "full" && <ellipse cx="51" cy="94.5" rx="34" ry="4" fill={ref("ground")} />}

        <g data-part="body">
          <g data-part="pose">
            {crop === "full" && (
              <>
                <g data-part="foot-right">
                  <Sneaker paint={ref} />
                </g>
                <g data-part="foot-left">
                  <g transform="translate(-18 2) rotate(4 62 87)">
                    <Sneaker paint={ref} />
                  </g>
                </g>
                <path
                  d="M33 34C31 44 30 67 23 76Q20 80 16 80Q22 84 32 82C40 93 63 90 69 77Q78 64 63 32Z"
                  fill={ref("coat")}
                  {...rim}
                />
                <path d="M45 35C48 49 39 62 40 76C41 92 64 89 70 72Q75 60 59 32Z" fill={ref("belly")} />
                <path d="M39 48Q50 66 68 56L67 52Z" fill="#374264" opacity=".21" />
                <g data-part="flipper-right">
                  <path
                    d="M62 39C70 38 78 51 74 55C71 58 62 51 52 57Q49 47 65 47Q59 42 62 39"
                    fill={ref("wing")}
                    {...rim}
                  />
                </g>
                <g data-part="flipper-left">
                  <path
                    d="M35 43C29 51 51 62 64 57C72 54 68 49 61 50C48 51 43 36 35 43Z"
                    fill={ref("wing")}
                    {...rim}
                  />
                  <path d="M45 44Q54 52 64 51Q54 54 45 44" fill="#607498" opacity=".46" />
                </g>
              </>
            )}
            <g transform={crop === "face" ? undefined : "translate(17 1) scale(.65)"}>
              <g transform="rotate(5 50 37)">
                <path d="M28 26Q4 32 10 37Q15 41 32 38Z" fill={ref("gold")} {...rim} />
                <path d="M11 37Q16 34 29 34L28 40Q15 40 11 37" fill="#a4510c" />
                <path
                  d="M22 36C22 16 35 11 51 11C70 11 77 23 78 39C81 54 68 60 52 60C34 60 18 55 22 36Z"
                  fill={ref("coat")}
                  {...rim}
                />
                <g data-part="face" ref={faceRef}>
                  <path
                    d="M52 36C48 22 31 23 30 39C20 46 30 58 50 60C68 62 82 50 73 41C74 25 59 24 52 36"
                    fill={ref("belly")}
                  />
                  <g fill={ref("blush")}>
                    <ellipse cx="34" cy="46" rx="6" ry="3.5" />
                    <ellipse cx="70" cy="46" rx="5" ry="3" />
                  </g>
                  <path d="M33 34Q39 28 46 34Q39 31 33 34M59 34Q65 30 70 34Q65 33 59 34" fill="#151c30" />
                  <g clipPath={ref("eyes")}>
                    <rect x="30" y="31" width="44" height="17" fill={ref("sclera")} />
                    <g data-part="eyes" ref={eyesRef}>
                      <g data-part="look">
                        {[42, 62].map((x) => (
                          <g key={x}>
                            <circle
                              cx={x}
                              cy="39.4"
                              r="4.4"
                              fill={ref("iris")}
                              stroke="#291821"
                              strokeWidth=".6"
                            />
                            <circle cx={x} cy="39" r="3.2" fill="#080d1b" />
                            <circle cx={x - 1.5} cy="39" r="1" fill="white" />
                            <circle cx={x + 1.8} cy="40.2" r=".65" fill="#fff" />
                          </g>
                        ))}
                      </g>
                    </g>
                    <g data-part="glint" opacity="0" fill="#fff">
                      <path d="M39 32H43L38 47H34ZM60 32H64L59 47H55Z" />
                    </g>
                    {["left", "right"].map((side, i) => (
                      <g key={side} data-part={`lid-${side}`}>
                        <rect x={31 + i * 22} y="15" width="21" height="17" fill={ref("belly")} />
                      </g>
                    ))}
                  </g>
                  <path d="M33 36Q41 36 48 39Q37 38 33 36M57 39Q63 36 71 36Q66 38 57 39" fill="#11172a" />
                  <g transform="translate(2 1) rotate(4 53 46)">
                    <path d="M43 47Q53 63 63 46Z" fill="#79505e" opacity=".18" />
                    <path data-part="beak-lower" d="M42 46Q53 62 64 44Z" fill={ref("orange")} />
                    <path d="M42 46Q52 57 64 44Q53 48 42 46" fill="#67221c" />
                    <path
                      d="M41 45.5C47 46 48 41 53 41S59 45 64 43.5Q64 46 55 49Q51 50 41 45.5"
                      fill={ref("gold")}
                    />
                    <path d="M41 45Q49 49 54 48.5Q61 47 64 43.5Q64 46 55 49.6Q49 51 41 45" fill="#6b2a15" />
                    <path d="M49 45Q52 41 56 44Q53 43 49 45" fill="#fff3af" />
                  </g>
                </g>
                <g data-part="cap">
                  <path d="M21 33C19 14 29 5 47 5Q73 4 77 31Q49 19 21 33Z" fill={ref("cap")} {...rim} />
                  <path d="M21 33C19 14 29 5 47 5Q32 9 34 28Z" fill={ref("gold")} />
                  <path d="M35 28Q33 10 47 5Q60 6 65 19" fill="none" stroke="#12192b" strokeWidth=".65" />
                  <path d="M47 25C47 10 70 12 72 29Z" fill="#090e1b" stroke="#57647b" strokeWidth=".65" />
                  <path d="M47 21Q59 20 72 24L73 29Q60 25 47 26Z" fill={ref("gold")} />
                  {[51, 55, 59, 63, 67].map((x, i) => (
                    <circle key={x} cx={x} cy={23.3 + i * i * 0.12} r=".85" fill="#7e400d" />
                  ))}
                  <path d="M21 33Q47 18 77 31" fill="none" stroke="#0b1123" strokeWidth="1.6" />
                  <path
                    d="M23 30Q32 25 44 24"
                    stroke="#fff"
                    strokeOpacity=".4"
                    strokeWidth=".55"
                    fill="none"
                    strokeDasharray="1 1"
                  />
                  <ellipse cx="46" cy="5" rx="3.2" ry="1.5" fill={ref("gold")} />
                  <circle cx="40" cy="16" r="1.25" fill="#172039" stroke="#69758e" strokeWidth=".5" />
                </g>
              </g>
              <Snore />
            </g>
          </g>
        </g>
      </svg>
    </Box>
  );
}

const rim = { stroke: "#a8c7ff", strokeWidth: 0.6, strokeOpacity: 0.42 };

function Sneaker({ paint }: { paint: (name: string) => string }) {
  return (
    <>
      <path d="M52 83Q61 85 67 81L71 86Q81 86 80 94Q69 97 52 94Z" fill={paint("wing")} stroke="#0d1528" />
      <path d="M68 92Q70 86 77 88Q81 89 80 94Q65 97 52 94V91Z" fill={paint("belly")} />
      <path d="M52 93Q68 95 80 93" stroke="#374259" strokeWidth=".7" fill="none" />
      <path
        d="M64 86L68 84M66 88L70 86M68 90L72 88"
        stroke="#ffc442"
        strokeWidth="1.4"
        strokeLinecap="round"
      />
      <circle cx="58" cy="88" r="2.3" fill="#fff" />
      <path d="M58 86L59.5 89H56.5Z" fill="#273550" />
    </>
  );
}

function Snore() {
  const z = (x: number, y: number, s: number) => `M${x} ${y} h${s} l-${s} ${s} h${s}`;
  return (
    <g
      data-part="zzz"
      opacity="0"
      fill="none"
      stroke="#7c86a8"
      strokeWidth="1.6"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path data-part="z1" d={z(74, 22, 3.5)} />
      <path data-part="z2" d={z(79, 15, 4.5)} />
      <path data-part="z3" d={z(84, 7, 5.5)} />
    </g>
  );
}

/** The gradients and clips, under ids unique to this mascot. */
function Paints({ uid }: { uid: string }) {
  return (
    <defs>
      <radialGradient id={`${uid}-coat`} cx=".34" cy=".24" r=".81">
        <stop stopColor="#455679" />
        <stop offset=".52" stopColor="#19253d" />
        <stop offset=".9" stopColor="#080f21" />
        <stop offset="1" stopColor="#26324a" />
      </radialGradient>
      <radialGradient id={`${uid}-wing`} cx=".36" cy=".23" r=".78">
        <stop stopColor="#40506c" />
        <stop offset=".7" stopColor="#172137" />
        <stop offset="1" stopColor="#070f21" />
      </radialGradient>
      <radialGradient id={`${uid}-belly`} cx=".45" cy=".4" r=".65">
        <stop stopColor="white" />
        <stop offset=".56" stopColor="#fffdf9" />
        <stop offset=".88" stopColor="#d9e2ef" />
        <stop offset="1" stopColor="#99afca" />
      </radialGradient>
      <radialGradient id={`${uid}-cap`} cx=".32" cy=".06" r=".85">
        <stop stopColor="#687691" />
        <stop offset=".65" stopColor="#34435e" />
        <stop offset="1" stopColor="#19243a" />
      </radialGradient>
      <radialGradient id={`${uid}-blush`}>
        <stop stopColor="#ff9671" stopOpacity=".24" />
        <stop offset="1" stopColor="#ff9471" stopOpacity="0" />
      </radialGradient>
      <linearGradient id={`${uid}-sclera`} x2="0" y2="1">
        <stop stopColor="#72829d" />
        <stop offset=".64" stopColor="#fff" />
      </linearGradient>
      <linearGradient id={`${uid}-iris`} x2="0" y2="1">
        <stop stopColor="#131526" />
        <stop offset=".6" stopColor="#663113" />
        <stop offset="1" stopColor="#ffa530" />
      </linearGradient>
      <linearGradient id={`${uid}-gold`} x2=".35" y2="1">
        <stop stopColor="#fff0a1" />
        <stop offset=".35" stopColor="#ffca3c" />
        <stop offset=".75" stopColor="#ff9d0e" />
        <stop offset="1" stopColor="#e86b0a" />
      </linearGradient>
      <linearGradient id={`${uid}-orange`} x2="0" y2="1">
        <stop stopColor="#b4390d" />
        <stop offset="1" stopColor="#ff921d" />
      </linearGradient>
      <radialGradient id={`${uid}-ground`}>
        <stop stopColor="#15172a" stopOpacity=".5" />
        <stop offset="1" stopColor="#15172a" stopOpacity="0" />
      </radialGradient>
      <clipPath id={`${uid}-eyes`}>
        <path d="M34 37Q42 37 48 39C48 47 34 46 34 37M57 39Q64 37 70 37C69 46 57 46 57 39" />
      </clipPath>
    </defs>
  );
}
