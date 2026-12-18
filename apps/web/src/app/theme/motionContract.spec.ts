import { expect, it } from "vitest";
import { durations, easings } from "@pingo/theme";
import { EASE, MOTION } from "@/shared/lib/motion/tokens";
import { system } from "@/app/theme";

it("publishes the JavaScript curves and durations in the composed Chakra theme", () => {
  expect(Object.keys(easings).sort()).toEqual(Object.keys(EASE).sort());
  for (const [name, value] of Object.entries(EASE)) {
    expect(system.token("easings." + name)).toBe(value);
  }
  const names = ["fast", "base", "enter", "slide"] as const;
  expect(Object.keys(durations).sort()).toEqual([...names].sort());
  for (const name of names) {
    expect(system.token("durations." + name)).toBe(MOTION[name] + "ms");
  }
});
