import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { render } from "@testing-library/react";
import { useRef, useState } from "react";
import { act } from "react";
import {
  canAnimate,
  motionRuntime,
  playCascade,
  playEnter,
  staggerDelay,
  useSlidingIndicator,
  MOTION,
} from "./index";

const animate = vi.fn(() => ({ cancel: vi.fn() }) as unknown as Animation);

function enableMotion(reduced = false) {
  motionRuntime.enabled = true;
  Object.defineProperty(Element.prototype, "animate", {
    value: animate,
    configurable: true,
    writable: true,
  });
  window.matchMedia = vi.fn().mockReturnValue({ matches: reduced }) as never;
}

beforeEach(() => animate.mockClear());

afterEach(() => {
  motionRuntime.enabled = false;
  delete (Element.prototype as { animate?: unknown }).animate;
});

describe("motion runtime", () => {
  it("is off under tests, so nothing animates and nothing is hidden", () => {
    const node = document.createElement("div");
    expect(canAnimate()).toBe(false);
    expect(playEnter(node)).toEqual([]);
    expect(node.style.opacity).toBe("");
  });

  it("stays off when the user asks for reduced motion", () => {
    enableMotion(true);
    expect(canAnimate()).toBe(false);
    expect(playEnter(document.createElement("div"))).toEqual([]);
  });

  it("plays an enter as an opacity fade and an added transform", () => {
    enableMotion();
    const animations = playEnter(document.createElement("div"), { y: 6 });
    expect(animations).toHaveLength(2);
    expect(animate).toHaveBeenNthCalledWith(
      1,
      [{ opacity: 0 }, { opacity: 1 }],
      expect.objectContaining({ fill: "backwards" }),
    );
    expect(animate).toHaveBeenNthCalledWith(
      2,
      [
        { transform: expect.stringContaining("translate3d(0px, 6px, 0)") },
        { transform: expect.stringContaining("translate3d(0px, 0px, 0)") },
      ],
      expect.objectContaining({ composite: "add" }),
    );
  });

  it("caps the cascade so a long list still settles fast", () => {
    enableMotion();
    expect(staggerDelay(3)).toBe(3 * MOTION.stagger);
    expect(staggerDelay(50)).toBe(MOTION.maxStaggered * MOTION.stagger);
    const nodes = Array.from({ length: 40 }, () =>
      document.createElement("div"),
    );
    playCascade(nodes);
    // two animations (fade + move) per item, for the capped number of items
    expect(animate).toHaveBeenCalledTimes((MOTION.maxStaggered + 2) * 2);
  });
});

function Tabs() {
  const root = useRef<HTMLDivElement>(null);
  const indicator = useRef<HTMLSpanElement>(null);
  const [active, setActive] = useState("a");
  useSlidingIndicator(root, indicator, "[data-active]", active);
  return (
    <div ref={root}>
      {["a", "b"].map((id) => (
        <button
          key={id}
          type="button"
          data-active={active === id ? "" : undefined}
          onClick={() => setActive(id)}
        >
          {id}
        </button>
      ))}
      <span ref={indicator} data-testid="indicator" />
    </div>
  );
}

describe("useSlidingIndicator", () => {
  it("uses layout dimensions while the parent dialog scales in", () => {
    const { getByTestId, getByText } = render(<Tabs />);
    const stage = getByText("b");
    Object.defineProperties(stage, {
      offsetParent: { value: stage.parentElement },
      offsetWidth: { value: 844 },
      offsetLeft: { value: 2 },
    });
    act(() => stage.click());
    expect(getByTestId("indicator").style.width).toBe("844px");
    expect(getByTestId("indicator").style.transform).toContain("translate3d(2px");
  });

  it("places the indicator on the active item and moves without a tween when motion is off", () => {
    const { getByTestId, getByText } = render(<Tabs />);
    const indicator = getByTestId("indicator");
    expect(indicator.style.opacity).toBe("1");
    expect(indicator.style.transform).toContain("translate3d(");
    act(() => getByText("b").click());
    expect(indicator.style.opacity).toBe("1");
    expect(animate).not.toHaveBeenCalled();
  });
});
