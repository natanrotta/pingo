import { defineSemanticTokens } from "@chakra-ui/react";

// Semantic aliases (Chakra v3), one `_light` and one `_dark` value each. Never
// `base`: several of these names also exist in Chakra's defaults (`bg.*`,
// `fg.*`, `border.*`, `shadows.xs…2xl`), which use `_light`. The merge would keep
// both keys, and Chakra's `_light` would beat our `base` in light mode.
//
// The values are the prototype's (`--panel`, `--bg-2`, `--bg-3`, `--line`,
// `--line-2`, `--text`, `--text-2`, `--text-3`, `--btn`…). The interface is
// black and gray. Color means something: a state (`status.*`), the
// conversation (`chat.*`), and the one accent, electric blue (`*.brand*`):
// the primary action, a link, what is selected or active. Attention is violet:
// there is no yellow, orange or amber.
export const semanticTokens = defineSemanticTokens({
  colors: {
    bg: {
      // Chakra's own neutral slots, restated so every stock component (menu,
      // popover, dialog, select…) paints from the same palette.
      DEFAULT: { value: { _light: "#ffffff", _dark: "#0f0f10" } },
      subtle: { value: { _light: "{colors.neutral.50}", _dark: "#151516" } },
      emphasized: {
        value: { _light: "{colors.neutral.100}", _dark: "#1b1b1d" },
      },
      // The floating layers (menus, popovers, dialogs, drawers): the panel
      // itself, lifted by its shadow ring rather than by a lighter fill.
      panel: { value: { _light: "#ffffff", _dark: "#0f0f10" } },
      // The page under the panels (`--canvas`), and the auth screens.
      canvas: { value: { _light: "#f6f6f7", _dark: "#0a0a0b" } },
      // The content panel, beside the rail.
      shell: { value: { _light: "#ffffff", _dark: "#0f0f10" } },
      surface: { value: { _light: "#ffffff", _dark: "#0f0f10" } },
      elevated: { value: { _light: "#ffffff", _dark: "#0f0f10" } },
      // A quiet box inside a panel: the header band of a table, a read-only or
      // copy field (`--bg-2`).
      sunken: { value: { _light: "{colors.neutral.50}", _dark: "#151516" } },
      muted: { value: { _light: "{colors.neutral.50}", _dark: "#151516" } },
      // The hover of a ghost control, the track of a segmented control and a
      // tag (`--bg-3`).
      hover: { value: { _light: "{colors.neutral.100}", _dark: "#1b1b1d" } },
      active: { value: { _light: "{colors.neutral.200}", _dark: "#212123" } },
      // The open item of a list that sits on the canvas (the open chat): one
      // step darker than the canvas in light, lighter in dark, so it shows on
      // the page gray, where `hover` does not. Its quiet text is `secondary`.
      selected: { value: { _light: "#e6e6e6", _dark: "#242426" } },
      // Tooltip chip and the notice at the bottom of the screen: ink in both
      // modes, with a rim of light in dark.
      ink: { value: { _light: "{colors.neutral.900}", _dark: "#09090a" } },
      // The night around the content panel, with a faint glow at the top
      // left. Dark in both modes: the panel is what follows the theme.
      backdrop: { value: { _light: "#060607", _dark: "#060607" } },
      "backdrop-glow": { value: { _light: "#141518", _dark: "#141518" } },
      // The blue haze over the top left of the backdrop.
      "backdrop-tint": {
        value: {
          _light: "rgba(60, 120, 255, 0.14)",
          _dark: "rgba(60, 120, 255, 0.14)",
        },
      },
      // The capsule of the rail over the backdrop, and the wash of an item
      // under the pointer.
      rail: {
        value: {
          _light: "rgba(255, 255, 255, 0.04)",
          _dark: "rgba(255, 255, 255, 0.04)",
        },
      },
      "rail-hover": {
        value: {
          _light: "rgba(255, 255, 255, 0.07)",
          _dark: "rgba(255, 255, 255, 0.07)",
        },
      },
      // A streak of light across a raised tile (the empty state's).
      shine: {
        value: {
          _light: "rgba(255, 255, 255, 0.75)",
          _dark: "rgba(255, 255, 255, 0.12)",
        },
      },
      // The blue that tints the top of the rail's capsule.
      "rail-tint": {
        value: {
          _light: "rgba(47, 107, 255, 0.12)",
          _dark: "rgba(47, 107, 255, 0.12)",
        },
      },
      // The dot of a nav item (unread, something waiting): light blue, with
      // its glow in `shadow.navDot`.
      "nav-dot": { value: { _light: "#6b97ff", _dark: "#8aadff" } },
      // Electric blue (`--btn`, `--brand-s`): the primary action and what is
      // picked. The solid stays dark enough for white text to keep AA; the
      // gradient of the primary button runs from `from` through `solid` to `to`.
      brand: {
        subtle: {
          value: { _light: "#eaf0ff", _dark: "rgba(91, 140, 255, 0.12)" },
        },
        "subtle-hover": {
          value: { _light: "#dce6ff", _dark: "rgba(91, 140, 255, 0.18)" },
        },
        emphasis: { value: { _light: "#1f55e0", _dark: "#8aadff" } },
        solid: { value: { _light: "#2b66fa", _dark: "#2a63f5" } },
        "solid-hover": { value: { _light: "#1f5af0", _dark: "#2b66fa" } },
        "solid-active": { value: { _light: "#1a4fd6", _dark: "#1f5af0" } },
        from: { value: { _light: "#6e9bff", _dark: "#7fa6ff" } },
        to: { value: { _light: "#1a4fd6", _dark: "#1c52e0" } },
        // The reflection at the top left of a blue tile.
        sheen: {
          value: {
            _light: "rgba(255, 255, 255, 0.38)",
            _dark: "rgba(255, 255, 255, 0.30)",
          },
        },
      },
      // Modal scrim: the page recedes behind a dim, slightly blurred veil.
      overlay: {
        value: { _light: "rgba(0, 0, 0, 0.40)", _dark: "rgba(0, 0, 0, 0.56)" },
      },
      // Drawer scrim: lighter, the page stays readable beside it.
      scrim: {
        value: { _light: "rgba(0, 0, 0, 0.18)", _dark: "rgba(0, 0, 0, 0.36)" },
      },
    },
    // Chakra's foreground slots (stock components read `fg`, `fg.muted`).
    fg: {
      DEFAULT: { value: { _light: "{colors.neutral.900}", _dark: "#ededed" } },
      muted: { value: { _light: "#6e6e6e", _dark: "#8a8a8a" } },
      subtle: { value: { _light: "#9a9a9a", _dark: "#5e5e60" } },
    },
    text: {
      primary: { value: { _light: "{colors.neutral.900}", _dark: "#ededed" } },
      secondary: {
        value: {
          _light: "{colors.neutral.600}",
          _dark: "{colors.neutral.400}",
        },
      },
      // `--text-3`, one notch darker in light mode so it keeps AA on the canvas.
      muted: { value: { _light: "#6e6e6e", _dark: "#8a8a8a" } },
      // Close to `muted` and never below AA: an example is text too. What tells
      // an empty field from a filled one is the grey against `text.primary`.
      placeholder: { value: { _light: "#757575", _dark: "#7c7c7e" } },
      disabled: { value: { _light: "#c4c4c4", _dark: "#434346" } },
      inverse: { value: { _light: "#ffffff", _dark: "{colors.neutral.900}" } },
      // `--brand-ink`: a link, an action in text ("Alterar"), the active item.
      link: { value: { _light: "#1f55e0", _dark: "#8aadff" } },
      brand: { value: { _light: "#1f55e0", _dark: "#8aadff" } },
      // Icons of the rail at rest, and under the pointer (on `bg.backdrop`).
      rail: {
        value: {
          _light: "rgba(255, 255, 255, 0.52)",
          _dark: "rgba(255, 255, 255, 0.52)",
        },
      },
      "rail-hover": { value: { _light: "#ffffff", _dark: "#ffffff" } },
      // On the ink chip (`bg.ink`).
      onInk: { value: { _light: "{colors.neutral.50}", _dark: "#ededed" } },
      // On `bg.brand.solid`: white in both modes.
      onBrand: { value: { _light: "#ffffff", _dark: "#ffffff" } },
    },
    border: {
      // `--line`: the hairline between surfaces and rows.
      DEFAULT: { value: { _light: "{colors.neutral.200}", _dark: "#212123" } },
      muted: { value: { _light: "{colors.neutral.100}", _dark: "#1b1b1d" } },
      subtle: { value: { _light: "{colors.neutral.200}", _dark: "#212123" } },
      // `--line-2`: the edge of a control (button, field, checkbox).
      default: { value: { _light: "{colors.neutral.300}", _dark: "#2c2c2f" } },
      emphasized: { value: { _light: "#d4d4d4", _dark: "#36363a" } },
      // The edge of a control under the pointer.
      strong: { value: { _light: "#c4c4c4", _dark: "#434346" } },
      // On the backdrop: the edge of the rail's capsule, and the ring of the
      // account button at rest and open.
      rail: {
        value: {
          _light: "rgba(255, 255, 255, 0.07)",
          _dark: "rgba(255, 255, 255, 0.07)",
        },
      },
      "rail-strong": {
        value: {
          _light: "rgba(255, 255, 255, 0.14)",
          _dark: "rgba(255, 255, 255, 0.14)",
        },
      },
      "rail-active": {
        value: {
          _light: "rgba(255, 255, 255, 0.55)",
          _dark: "rgba(255, 255, 255, 0.55)",
        },
      },
      // The keyboard focus ring and the edge of what is picked.
      brand: { value: { _light: "#2f6bff", _dark: "#5b8cff" } },
      // The edge of a focused field: the blue, softened into the hairline
      // (`color-mix(brand 55%, line-2)`, darkened to 3:1), under the
      // `input-focus` halo.
      focus: { value: { _light: "#6489ee", _dark: "#4f6fbf" } },
    },
    status: {
      // The only green: connected, delivered, saved.
      success: {
        // On the ink chip (`bg.ink`), which is dark in both modes.
        onInk: { value: { _light: "#4cc38a", _dark: "#4cc38a" } },
        fg: { value: { _light: "#18794e", _dark: "#4cc38a" } },
        solid: { value: { _light: "#18794e", _dark: "#2f9e6a" } },
        bg: { value: { _light: "#eaf6ef", _dark: "rgba(76, 195, 138, 0.10)" } },
        border: {
          value: { _light: "#cbe8d6", _dark: "rgba(76, 195, 138, 0.28)" },
        },
      },
      // Attention is violet, never yellow or orange (project rule).
      warning: {
        // On the ink chip (`bg.ink`), which is dark in both modes.
        onInk: { value: { _light: "#a594ff", _dark: "#a594ff" } },
        fg: { value: { _light: "#6550c9", _dark: "#a594ff" } },
        solid: { value: { _light: "#6550c9", _dark: "#7f6ce8" } },
        bg: {
          value: { _light: "#f3f1fd", _dark: "rgba(165, 148, 255, 0.12)" },
        },
        border: {
          value: { _light: "#ddd6f8", _dark: "rgba(165, 148, 255, 0.30)" },
        },
      },
      error: {
        // On the ink chip (`bg.ink`), which is dark in both modes.
        onInk: { value: { _light: "#ff6369", _dark: "#ff6369" } },
        fg: { value: { _light: "#cd2b31", _dark: "#ff6369" } },
        // The danger button's fill: white text reaches AA on it in both modes.
        solid: { value: { _light: "#cd2b31", _dark: "#d4373c" } },
        "solid-hover": { value: { _light: "#b8252b", _dark: "#c23035" } },
        bg: { value: { _light: "#fdf0f0", _dark: "rgba(255, 99, 105, 0.10)" } },
        border: {
          value: { _light: "#f5cacb", _dark: "rgba(255, 99, 105, 0.28)" },
        },
      },
      // The only blue of the interface: live work (a device pairing, a message
      // being sent). In green it would read as "connected".
      info: {
        // On the ink chip (`bg.ink`), which is dark in both modes.
        onInk: { value: { _light: "#52a9ff", _dark: "#52a9ff" } },
        fg: { value: { _light: "#0d6ecd", _dark: "#52a9ff" } },
        solid: { value: { _light: "#0d6ecd", _dark: "#2f8ae0" } },
        bg: { value: { _light: "#edf5fd", _dark: "rgba(82, 169, 255, 0.10)" } },
        border: {
          value: { _light: "#c9dff7", _dark: "rgba(82, 169, 255, 0.28)" },
        },
      },
      // Teal: a campaign set for later. Blue is live work, so a scheduled one
      // in blue read as already sending.
      scheduled: {
        fg: { value: { _light: "#0b6f7c", _dark: "#3cc4d3" } },
        solid: { value: { _light: "#0b6f7c", _dark: "#2aa6b4" } },
        bg: { value: { _light: "#e6f4f6", _dark: "rgba(60, 196, 211, 0.10)" } },
        border: {
          value: { _light: "#c3e3e8", _dark: "rgba(60, 196, 211, 0.28)" },
        },
      },
      neutral: {
        fg: {
          value: {
            _light: "{colors.neutral.600}",
            _dark: "{colors.neutral.400}",
          },
        },
        bg: { value: { _light: "{colors.neutral.100}", _dark: "#1b1b1d" } },
        border: { value: { _light: "{colors.neutral.300}", _dark: "#2c2c2f" } },
      },
    },
    // The conversation: its wall, the two bubbles and their ink. The prototype
    // draws it like the phone does, so it carries its own green and blue.
    chat: {
      // The app's own gray (`bg.canvas`), so the list and the conversation
      // beside it are one surface.
      bg: { value: { _light: "#f6f6f7", _dark: "#0a0a0b" } },
      in: { value: { _light: "#ffffff", _dark: "#18181a" } },
      "in-border": { value: { _light: "#ececea", _dark: "#232326" } },
      out: { value: { _light: "#e6f5eb", _dark: "#0f3324" } },
      "out-border": { value: { _light: "#d6ecdd", _dark: "#174431" } },
      text: { value: { _light: "{colors.neutral.900}", _dark: "#ededed" } },
      // Time, ticks at rest, captions. One notch darker than the prototype in
      // light and lighter in dark, so it keeps AA on the outgoing bubble, also
      // under its wash (a contact card's number).
      meta: { value: { _light: "#666666", _dark: "#a3a3a3" } },
      // Read ticks, the buttons under a bubble, template variables. Darker than
      // the prototype's `#2E9FE6` in light mode: the button labels are text.
      tick: { value: { _light: "#1874b0", _dark: "#53bdeb" } },
      // A tint of the ink over a bubble: a quote, a document chip, a map.
      wash: {
        value: {
          _light: "rgba(10, 10, 10, 0.05)",
          _dark: "rgba(237, 237, 237, 0.06)",
        },
      },
      // A file that has no picture yet.
      media: {
        value: {
          _light: "rgba(10, 10, 10, 0.07)",
          _dark: "rgba(237, 237, 237, 0.07)",
        },
      },
      // The quote bar: our message is green, theirs violet. The name above a
      // quote is AA on the green bubble under its wash.
      "quote-me": { value: { _light: "#166f48", _dark: "#4cc38a" } },
      "quote-them": { value: { _light: "#6550c9", _dark: "#a594ff" } },
      // The ring around a story, Instagram's gradient without its yellow.
      "story-from": { value: { _light: "#d62976", _dark: "#e0428a" } },
      "story-to": { value: { _light: "#4f5bd5", _dark: "#6c77e0" } },
      heart: { value: { _light: "#e0245e", _dark: "#ff4d7d" } },
      // The dark veil over a picture (a video's play button, its length) and
      // the white drawn on it. A picture is a picture in both modes. Dark
      // enough that the white keeps AA even over a white picture.
      overlay: {
        value: { _light: "rgba(0, 0, 0, 0.56)", _dark: "rgba(0, 0, 0, 0.56)" },
      },
      "on-overlay": { value: { _light: "#ffffff", _dark: "#ffffff" } },
      // What sits on the blue play button of a voice note.
      "on-tick": { value: { _light: "#ffffff", _dark: "#0b0b0c" } },
      // The name of whoever wrote in a group, picked by a hash of the name.
      author: {
        "1": { value: { _light: "#c2417a", _dark: "#f06ba8" } },
        "2": { value: { _light: "#6550c9", _dark: "#a594ff" } },
        "3": { value: { _light: "#0d6ecd", _dark: "#52a9ff" } },
        "4": { value: { _light: "#0f7f60", _dark: "#4cc3a5" } },
      },
    },
    // The dot of a contact tag: the keys of `TAG_COLORS`
    // (`@pingo/shared-types`). The dot is colored; where a tag is picked its
    // chip takes a faint wash of it (`TAG_TINTS`, web), elsewhere it is gray.
    tag: {
      blue: { value: { _light: "#0d6ecd", _dark: "#52a9ff" } },
      sky: { value: { _light: "#0a7ea4", _dark: "#4cc5ec" } },
      teal: { value: { _light: "#0f7f72", _dark: "#3fc4b2" } },
      green: { value: { _light: "#18794e", _dark: "#4cc38a" } },
      purple: { value: { _light: "#6550c9", _dark: "#a594ff" } },
      pink: { value: { _light: "#c2417a", _dark: "#f06ba8" } },
      red: { value: { _light: "#cd2b31", _dark: "#ff6369" } },
      indigo: { value: { _light: "#3949b0", _dark: "#7385ff" } },
      petrol: { value: { _light: "#12526a", _dark: "#3395ad" } },
      mint: { value: { _light: "#329052", _dark: "#94e8be" } },
      lime: { value: { _light: "#668514", _dark: "#b0d956" } },
      violet: { value: { _light: "#9339c7", _dark: "#ce8bff" } },
      fuchsia: { value: { _light: "#b522a2", _dark: "#e75cdb" } },
      wine: { value: { _light: "#891e49", _dark: "#d44c73" } },
      slate: { value: { _light: "#475569", _dark: "#7d90ac" } },
      gray: {
        value: {
          _light: "{colors.neutral.500}",
          _dark: "{colors.neutral.400}",
        },
      },
    },
    // The avatar of an AI agent, by the index the API stores (0 to 8). The
    // colour is the agent's identity, so it is the same in both modes; only
    // the black one lifts off the dark canvas.
    agent: {
      "0": { value: { _light: "#2f6bff", _dark: "#2f6bff" } },
      "1": { value: { _light: "#8b3dff", _dark: "#8b3dff" } },
      "2": { value: { _light: "#e8358f", _dark: "#e8358f" } },
      "3": { value: { _light: "#e5322d", _dark: "#e5322d" } },
      "4": { value: { _light: "#1fb25a", _dark: "#1fb25a" } },
      "5": { value: { _light: "#13b0a5", _dark: "#13b0a5" } },
      "6": { value: { _light: "#4b4fe0", _dark: "#4b4fe0" } },
      "7": { value: { _light: "#111113", _dark: "#4a4a55" } },
      "8": { value: { _light: "#8a8a94", _dark: "#8a8a94" } },
    },
    // colorPalette slots: without them, `colorPalette="brand"` renders nothing.
    // Checkbox, radio, switch and the like fill with them.
    brand: {
      solid: { value: { _light: "#2b66fa", _dark: "#2a63f5" } },
      contrast: { value: { _light: "#ffffff", _dark: "#ffffff" } },
      fg: { value: { _light: "#1f55e0", _dark: "#8aadff" } },
      muted: {
        value: { _light: "#dce6ff", _dark: "rgba(91, 140, 255, 0.24)" },
      },
      subtle: {
        value: { _light: "#eaf0ff", _dark: "rgba(91, 140, 255, 0.12)" },
      },
      emphasized: {
        value: { _light: "#c3d4ff", _dark: "rgba(91, 140, 255, 0.32)" },
      },
      focusRing: { value: { _light: "#2f6bff", _dark: "#5b8cff" } },
    },
  },
  shadows: {
    // Surfaces are separated by 1px hairlines; elevation is for what floats.
    // Each level is a hairline ring and a soft drop. In dark mode the ring
    // becomes a rim of light. Chakra's stock recipes read the bare `xs…2xl`.
    xs: {
      value: {
        _light: "0 1px 1px rgba(0, 0, 0, 0.04)",
        _dark: "0 1px 1px rgba(0, 0, 0, 0.40)",
      },
    },
    sm: {
      value: {
        _light: "0 0 0 1px rgba(0, 0, 0, 0.05), 0 1px 2px rgba(0, 0, 0, 0.05)",
        _dark:
          "0 0 0 1px rgba(255, 255, 255, 0.06), 0 1px 2px rgba(0, 0, 0, 0.40)",
      },
    },
    md: {
      value: {
        _light:
          "0 0 0 1px rgba(0, 0, 0, 0.05), 0 6px 20px -12px rgba(0, 0, 0, 0.14)",
        _dark:
          "0 0 0 1px rgba(255, 255, 255, 0.06), 0 6px 20px -12px rgba(0, 0, 0, 0.60)",
      },
    },
    // `--sh-pop`: menus, popovers, dialogs.
    lg: {
      value: {
        _light:
          "0 0 0 1px rgba(0, 0, 0, 0.06), 0 14px 36px -10px rgba(0, 0, 0, 0.22), 0 3px 8px -3px rgba(0, 0, 0, 0.08)",
        _dark:
          "0 0 0 1px rgba(255, 255, 255, 0.08), 0 18px 40px -10px rgba(0, 0, 0, 0.70)",
      },
    },
    xl: {
      value: {
        _light:
          "0 0 0 1px rgba(0, 0, 0, 0.06), 0 20px 44px -12px rgba(0, 0, 0, 0.24), 0 4px 10px -4px rgba(0, 0, 0, 0.08)",
        _dark:
          "0 0 0 1px rgba(255, 255, 255, 0.08), 0 22px 48px -12px rgba(0, 0, 0, 0.75)",
      },
    },
    "2xl": {
      value: {
        _light:
          "0 0 0 1px rgba(0, 0, 0, 0.06), 0 28px 60px -16px rgba(0, 0, 0, 0.28), 0 6px 14px -6px rgba(0, 0, 0, 0.10)",
        _dark:
          "0 0 0 1px rgba(255, 255, 255, 0.08), 0 28px 60px -16px rgba(0, 0, 0, 0.80)",
      },
    },
    shadow: {
      // `.panel`: a hairline border carries the edge, the shadow only settles it.
      card: {
        value: {
          _light:
            "0 1px 2px rgba(0, 0, 0, 0.03), 0 6px 20px -12px rgba(0, 0, 0, 0.10)",
          _dark:
            "0 1px 2px rgba(0, 0, 0, 0.30), 0 6px 20px -12px rgba(0, 0, 0, 0.50)",
        },
      },
      cardHover: {
        value: {
          _light:
            "0 1px 2px rgba(0, 0, 0, 0.04), 0 10px 24px -12px rgba(0, 0, 0, 0.18)",
          _dark:
            "0 1px 2px rgba(0, 0, 0, 0.30), 0 10px 24px -12px rgba(0, 0, 0, 0.70)",
        },
      },
      panel: {
        value: {
          _light: "{shadows.lg}",
          _dark: "{shadows.lg}",
        },
      },
      lg: {
        value: {
          _light: "{shadows.xl}",
          _dark: "{shadows.xl}",
        },
      },
      inner: {
        value: {
          _light: "inset 0 1px 2px rgba(0, 0, 0, 0.04)",
          _dark: "inset 0 1px 2px rgba(0, 0, 0, 0.30)",
        },
      },
      // `--sh-btn`: the resting edge of a button, a field or an icon tile.
      control: {
        value: {
          _light: "0 1px 1px rgba(0, 0, 0, 0.04)",
          _dark: "0 1px 1px rgba(0, 0, 0, 0.40)",
        },
      },
      // The primary button: a light top edge, a blue rim and a soft blue glow
      // under it.
      solid: {
        value: {
          _light:
            "inset 0 1px 0 rgba(255, 255, 255, 0.28), 0 0 0 1px #1a4fd6, 0 1px 2px rgba(0, 0, 0, 0.18), 0 8px 18px -8px rgba(47, 107, 255, 0.45)",
          _dark:
            "inset 0 1px 0 rgba(255, 255, 255, 0.24), 0 0 0 1px #1c52e0, 0 1px 2px rgba(0, 0, 0, 0.40), 0 8px 18px -8px rgba(62, 120, 255, 0.50)",
        },
      },
      // A card or option that is picked: a blue edge and a faint blue lift.
      selected: {
        value: {
          _light:
            "0 0 0 1px #2f6bff, 0 8px 20px -12px rgba(47, 107, 255, 0.45)",
          _dark: "0 0 0 1px #5b8cff, 0 8px 20px -12px rgba(91, 140, 255, 0.40)",
        },
      },
      // The tile of a page header: the blue gradient's rim and drop.
      tile: {
        value: {
          _light:
            "inset 0 1px 0 rgba(255, 255, 255, 0.35), inset 0 0 0 1px rgba(255, 255, 255, 0.12), inset 0 -2px 4px rgba(0, 0, 0, 0.18), 0 0 0 1px #1a4fd6, 0 1px 2px rgba(0, 0, 0, 0.15), 0 10px 20px -10px rgba(47, 107, 255, 0.45)",
          _dark:
            "inset 0 1px 0 rgba(255, 255, 255, 0.30), inset 0 0 0 1px rgba(255, 255, 255, 0.10), inset 0 -2px 4px rgba(0, 0, 0, 0.25), 0 0 0 1px #1c52e0, 0 1px 2px rgba(0, 0, 0, 0.40), 0 10px 20px -10px rgba(62, 120, 255, 0.50)",
        },
      },
      // The active chip of a segmented control.
      segment: {
        value: {
          _light: "0 0 0 1px #e2e2e2, 0 1px 2px rgba(0, 0, 0, 0.06)",
          _dark: "0 0 0 1px #2c2c2f, 0 1px 2px rgba(0, 0, 0, 0.40)",
        },
      },
      // The empty state's tile: a hairline, a long soft drop, a lit top edge.
      emptyTile: {
        value: {
          _light:
            "0 0 0 1px #e2e2e2, 0 1px 2px rgba(0, 0, 0, 0.05), 0 14px 26px -12px rgba(0, 0, 0, 0.28), inset 0 1px 0 rgba(255, 255, 255, 0.90)",
          _dark:
            "0 0 0 1px #2c2c2f, 0 16px 30px -12px rgba(0, 0, 0, 0.90), inset 0 1px 0 rgba(255, 255, 255, 0.07)",
        },
      },
      // The rail's capsule: a lit top edge and a long soft drop.
      rail: {
        value: {
          _light:
            "inset 0 1px 0 rgba(255, 255, 255, 0.08), 0 20px 40px -20px rgba(0, 0, 0, 0.80)",
          _dark:
            "inset 0 1px 0 rgba(255, 255, 255, 0.08), 0 20px 40px -20px rgba(0, 0, 0, 0.80)",
        },
      },
      // The dot of a nav item: a ring of the backdrop and a blue glow.
      navDot: {
        value: {
          _light: "0 0 0 2px #060607, 0 0 10px rgba(107, 151, 255, 0.85)",
          _dark: "0 0 0 2px #060607, 0 0 10px rgba(91, 140, 255, 0.85)",
        },
      },
      // A drawer, against the page it covers.
      drawer: {
        value: {
          _light: "-18px 0 40px -18px rgba(0, 0, 0, 0.35)",
          _dark: "-18px 0 40px -18px rgba(0, 0, 0, 0.80)",
        },
      },
      // The notice at the bottom of the screen.
      toast: {
        value: {
          _light:
            "0 0 0 1px rgba(255, 255, 255, 0.10), 0 12px 30px -8px rgba(0, 0, 0, 0.50)",
          _dark:
            "0 0 0 1px rgba(255, 255, 255, 0.12), 0 12px 30px -8px rgba(0, 0, 0, 0.80)",
        },
      },
      // Pingo only: the pulse of a connected device (its keyframes
      // interpolate the two).
      liveLow: {
        value: {
          _light:
            "0 0 0 1px rgba(24, 121, 78, 0.12), 0 0 22px rgba(24, 121, 78, 0.05)",
          _dark:
            "0 0 0 1px rgba(76, 195, 138, 0.12), 0 0 22px rgba(76, 195, 138, 0.05)",
        },
      },
      liveHigh: {
        value: {
          _light:
            "0 0 0 1px rgba(24, 121, 78, 0.26), 0 0 30px rgba(24, 121, 78, 0.10)",
          _dark:
            "0 0 0 1px rgba(76, 195, 138, 0.26), 0 0 30px rgba(76, 195, 138, 0.10)",
        },
      },
    },
    // Focus: bare keys, so `boxShadow: "outline"` keeps working.
    outline: {
      value: {
        _light: "0 0 0 2px rgba(10, 10, 10, 0.85)",
        _dark: "0 0 0 2px rgba(237, 237, 237, 0.85)",
      },
    },
    // `--focus`: the soft halo around a focused field.
    "input-focus": {
      value: {
        _light: "0 0 0 4px rgba(47, 107, 255, 0.18)",
        _dark: "0 0 0 4px rgba(91, 140, 255, 0.20)",
      },
    },
    "input-error": {
      value: {
        _light: "0 0 0 3px rgba(205, 43, 49, 0.12)",
        _dark: "0 0 0 3px rgba(255, 99, 105, 0.20)",
      },
    },
  },
});
