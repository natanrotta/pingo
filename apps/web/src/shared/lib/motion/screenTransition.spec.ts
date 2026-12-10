import { describe, expect, it, vi } from "vitest";
import { originOf, playScreenTransition } from "./screenTransition";

describe("playScreenTransition", () => {
  it("only applies the change when motion is off (tests, reduced motion)", async () => {
    const update = vi.fn();
    const start = vi.fn();
    Object.assign(document, { startViewTransition: start });
    await playScreenTransition("ink", update, { x: 1, y: 1 });
    expect(update).toHaveBeenCalledTimes(1);
    expect(start).not.toHaveBeenCalled();
    Reflect.deleteProperty(document, "startViewTransition");
  });
});

describe("originOf", () => {
  it("is the middle of the element", () => {
    const element = document.createElement("button");
    element.getBoundingClientRect = () =>
      ({ left: 10, top: 20, width: 40, height: 10 }) as DOMRect;
    expect(originOf(element)).toEqual({ x: 30, y: 25 });
  });

  it("is nothing without an element", () => {
    expect(originOf(null)).toBeUndefined();
  });
});
