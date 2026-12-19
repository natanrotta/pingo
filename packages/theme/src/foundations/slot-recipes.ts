import { FIELD_HEIGHT } from "./recipes";
import { defineSlotRecipe } from "@chakra-ui/react";
import {
  cardAnatomy,
  checkboxAnatomy,
  switchAnatomy,
  comboboxAnatomy,
  dialogAnatomy,
  drawerAnatomy,
  hoverCardAnatomy,
  menuAnatomy,
  numberInputAnatomy,
  popoverAnatomy,
  selectAnatomy,
  tabsAnatomy,
  tooltipAnatomy,
} from "@chakra-ui/react/anatomy";
import { dialogMotion, popMotion, scrimMotion } from "./animations";

/**
 * The chrome of every compound component, after the prototype, so the stock
 * Chakra parts and the hand-built ones read as one product:
 *
 * - **Titles** are 14px at 600 with the title tracking.
 * - **Floating layers** (menu, select, combobox, popover, hover card) share one
 *   shape (`.pop`): a 12px corner, the panel color, the `lg` elevation (which
 *   carries its own hairline ring) and a 4px inner gutter. Their items (`.pi`)
 *   are 32px rows, 7px corners, highlighted with the `bg.hover` wash.
 * - **Dialogs** (`.mcard`): a 14px corner, a 52px header and a footer, both
 *   split from the body by a hairline, over a dim, slightly blurred scrim.
 * - **Drawers** (`.rdrawer`): the panel color, a hairline on the open edge and
 *   a soft shadow, over a light scrim.
 * - **Tooltips** are ink chips in both modes.
 * - **Tabs** (`.tab`): gray labels, the active one in ink at 600; a soft pill
 *   behind a tab under the pointer. The 2px underline is drawn by `PageTabs`,
 *   one bar that slides between the tabs.
 *
 * Open/close motion comes from `animations.ts`.
 */
const titleSlot = {
  fontFamily: "heading",
  fontWeight: "600",
  fontSize: "md",
  letterSpacing: "-0.015em",
} as const;

const floatingContent = {
  bg: "bg.panel",
  borderRadius: "xl",
  boxShadow: "lg",
  borderWidth: "0",
  transformOrigin: "var(--transform-origin)",
  ...popMotion,
} as const;

const floatingItem = {
  borderRadius: "7px",
  minH: "8",
  fontSize: "sm",
  color: "text.primary",
  transitionProperty: "background-color, color",
  transitionDuration: "100ms",
  _highlighted: { bg: "bg.hover" },
  "& :where(svg)": { color: "text.muted" },
} as const;

const backdrop = {
  bg: "bg.overlay",
  backdropFilter: "blur(3px)",
  ...scrimMotion,
} as const;

/** The hairline band of a dialog's or a drawer's header and footer. Both
 *  keep their size (`flex: none`, where Chakra's `flex: 0` let a fixed-height
 *  dialog squeeze the header to its minimum); only the body gives way. */
const headerBand = {
  minH: "52px",
  flex: "none",
  display: "flex",
  alignItems: "center",
  gap: "2",
  px: "4.5",
  py: "0",
  borderBottomWidth: "1px",
  borderColor: "border.subtle",
} as const;

const footerBand = {
  flex: "none",
  display: "flex",
  justifyContent: "flex-end",
  gap: "2",
  px: "3.5",
  py: "3",
  borderTopWidth: "1px",
  borderColor: "border.subtle",
} as const;

export const dialogSlotRecipe = defineSlotRecipe({
  slots: dialogAnatomy.keys(),
  base: {
    title: titleSlot,
    description: { color: "text.secondary", fontSize: "sm", lineHeight: "1.6" },
    backdrop,
    content: {
      bg: "bg.panel",
      borderRadius: "2xl",
      boxShadow: "lg",
      overflow: "hidden",
    },
    header: headerBand,
    body: { px: "4.5", py: "4.5" },
    footer: footerBand,
    closeTrigger: { top: "2.5", insetEnd: "2.5" },
  },
  variants: {
    // `scale` is Chakra's default preset for every dialog; its own keyframes
    // live in the variant, so ours must too to win.
    motionPreset: { scale: { content: dialogMotion } },
  },
});

export const drawerSlotRecipe = defineSlotRecipe({
  slots: drawerAnatomy.keys(),
  base: {
    title: { ...titleSlot, fontSize: "sm" },
    backdrop: { bg: "bg.scrim", ...scrimMotion },
    content: {
      bg: "bg.panel",
      boxShadow: "shadow.drawer",
      borderColor: "border.subtle",
      _open: {
        animationDuration: "320ms",
        animationTimingFunction: "cubic-bezier(0.2, 0.8, 0.2, 1)",
      },
      _closed: {
        animationDuration: "200ms",
        animationTimingFunction: "cubic-bezier(0.4, 0, 1, 1)",
      },
    },
    header: headerBand,
    body: { px: "4.5", py: "4" },
    footer: footerBand,
    closeTrigger: { top: "2.5", insetEnd: "2.5" },
  },
  variants: {
    placement: {
      end: { content: { borderStartWidth: "1px" } },
      start: { content: { borderEndWidth: "1px" } },
    },
  },
});

export const cardSlotRecipe = defineSlotRecipe({
  slots: cardAnatomy.keys(),
  base: {
    title: titleSlot,
    root: { borderRadius: "2xl" },
  },
  variants: {
    variant: {
      outline: {
        root: {
          bg: "bg.surface",
          borderColor: "border.subtle",
          boxShadow: "shadow.card",
        },
      },
      elevated: {
        root: { bg: "bg.surface", boxShadow: "md" },
      },
      subtle: {
        root: { bg: "bg.muted" },
      },
    },
  },
});

export const popoverSlotRecipe = defineSlotRecipe({
  slots: popoverAnatomy.keys(),
  base: {
    title: titleSlot,
    content: { ...floatingContent, "--popover-bg": "colors.bg.panel" },
  },
});

export const hoverCardSlotRecipe = defineSlotRecipe({
  slots: hoverCardAnatomy.keys(),
  base: {
    content: { ...floatingContent, "--hovercard-bg": "colors.bg.panel" },
  },
});

export const menuSlotRecipe = defineSlotRecipe({
  slots: menuAnatomy.keys(),
  base: {
    content: {
      ...floatingContent,
      "--menu-bg": "colors.bg.panel",
      minW: "220px",
    },
    item: { ...floatingItem, gap: "2.5" },
    itemGroupLabel: {
      fontWeight: "500",
      color: "text.muted",
      fontSize: "0.71875rem",
      px: "2.5",
      pt: "2",
      pb: "1",
    },
    separator: { bg: "border.subtle", mx: "-1", my: "1" },
  },
  variants: {
    variant: {
      subtle: { item: { _highlighted: { bg: "bg.hover" } } },
    },
    size: {
      md: {
        content: { padding: "1" },
        item: {
          px: "2.5",
          py: "0",
          // Chakra leaves room on the left of a radio or checkbox item for its
          // check; ours sits on the right, so the item starts like any other.
          "&[data-type]": { ps: "2.5" },
        },
      },
    },
  },
});

export const selectSlotRecipe = defineSlotRecipe({
  slots: selectAnatomy.keys(),
  base: {
    trigger: {h: FIELD_HEIGHT, minH: FIELD_HEIGHT, maxH: FIELD_HEIGHT},
    content: { ...floatingContent, padding: "1" },
    item: floatingItem,
  },
});

export const comboboxSlotRecipe = defineSlotRecipe({
  slots: comboboxAnatomy.keys(),
  base: {
    input: {h: FIELD_HEIGHT, minH: FIELD_HEIGHT, maxH: FIELD_HEIGHT},
    content: { ...floatingContent, padding: "1" },
    item: floatingItem,
  },
});

// A checkbox that gets checked swells a little with a bounce while its tick
// draws itself (`.chk.on`); reduced motion collapses both.
export const checkboxSlotRecipe = defineSlotRecipe({
  slots: checkboxAnatomy.keys(),
  base: {
    control: {
      transitionProperty: "background-color, border-color, box-shadow",
      transitionDuration: "150ms",
      _checked: {
        animation: "pingo-check-pop 320ms var(--chakra-easings-bounce)",
        // Whatever draws the tick (Chakra's indicator or a custom glyph).
        "& svg :is(path, polyline)": {
          strokeDasharray: "26",
          animation:
            "pingo-check-draw 320ms var(--chakra-easings-out) 40ms backwards",
        },
      },
    },
  },
});

// The switch's knob travels with a spring (`.sw::after`). On, it is blue
// (the brand palette) everywhere; a call site may still pass its own.
export const switchSlotRecipe = defineSlotRecipe({
  slots: switchAnatomy.keys(),
  base: {
    root: { colorPalette: "brand" },
    control: { transitionDuration: "250ms" },
    thumb: {
      transitionProperty: "translate, background-color",
      transitionDuration: "350ms, 200ms",
      transitionTimingFunction: "var(--chakra-easings-bounce), ease",
    },
  },
});

export const tooltipSlotRecipe = defineSlotRecipe({
  slots: tooltipAnatomy.keys(),
  base: {
    content: {
      "--tooltip-bg": "colors.bg.ink",
      color: "text.onInk",
      borderRadius: "7px",
      fontSize: "xs",
      fontWeight: "500",
      boxShadow: "shadow.toast",
      px: "2.5",
      py: "1.5",
    },
  },
});

export const tabsSlotRecipe = defineSlotRecipe({
  slots: tabsAnatomy.keys(),
  base: {
    trigger: {
      fontWeight: "500",
      transitionProperty: "color, background-color, box-shadow",
      transitionDuration: "150ms",
      // Inside the trigger: the strip scrolls sideways, which would clip a
      // ring drawn outside it.
      _focusVisible: { outlineColor: "border.brand", outlineOffset: "-2px" },
    },
  },
  variants: {
    variant: {
      line: {
        list: { borderColor: "border.subtle", gap: "26px" },
        trigger: {
          px: "1px",
          gap: "7px",
          color: "text.muted",
          textStyle: "tab",
          isolation: "isolate",
          transitionDuration: "200ms",
          // The soft pill behind a tab under the pointer (`.tab::before`).
          _after: {
            content: '""',
            position: "absolute",
            insetX: "-9px",
            top: "50%",
            h: "28px",
            mt: "-14px",
            borderRadius: "8px",
            bg: "bg.hover",
            opacity: 0,
            transform: "scale(0.9)",
            transition:
              "opacity 180ms ease, transform 300ms var(--chakra-easings-out)",
            zIndex: -1,
            pointerEvents: "none",
          },
          _hover: {
            color: "text.primary",
            _after: { opacity: 1, transform: "scale(1)" },
          },
          _selected: {
            color: "text.primary",
            fontWeight: "600",
            _after: { opacity: 0 },
            // The underline is one bar that slides between the tabs
            // (`PageTabs`), not one per tab.
            _horizontal: { "--indicator-color": "transparent" },
          },
        },
      },
    },
  },
});

// The stepper (`.stepper`): the field, and a 28px column with the two arrows
// split by hairlines.
export const numberInputSlotRecipe = defineSlotRecipe({
  slots: numberInputAnatomy.keys(),
  base: {
    input: {h: FIELD_HEIGHT, minH: FIELD_HEIGHT, maxH: FIELD_HEIGHT},
    control: {
      "--stepper-width": "28px",
      margin: "0",
      height: "100%",
      borderStartWidth: "1px",
      borderColor: "border.default",
    },
    incrementTrigger: {
      color: "text.muted",
      borderTopEndRadius: "md",
      _hover: { bg: "bg.hover", color: "text.primary" },
    },
    decrementTrigger: {
      color: "text.muted",
      borderBottomEndRadius: "md",
      borderTopWidth: "1px",
      borderColor: "border.default",
      _hover: { bg: "bg.hover", color: "text.primary" },
    },
  },
});
