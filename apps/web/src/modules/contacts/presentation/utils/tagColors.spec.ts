import { describe, expect, it } from "vitest";
import { TAG_COLORS } from "@pingo/shared-types";
import { TAG_COLOR_TOKENS, tagColorToken, tagTint } from "./tagColors";

describe("tagColors", () => {
  it("has a token for every key of the palette", () => {
    for (const color of TAG_COLORS) {
      expect(TAG_COLOR_TOKENS[color]).toBe(`tag.${color}`);
    }
  });

  it("draws an unknown color gray", () => {
    expect(tagColorToken("pink")).toBe("tag.pink");
    expect(tagColorToken("orange")).toBe("tag.gray");
  });

  it("washes a chip in its own color, an unknown one in gray", () => {
    for (const color of TAG_COLORS) {
      expect(tagTint(color)).toContain(`{colors.tag.${color}}`);
    }
    expect(tagTint("orange")).toContain("{colors.tag.gray}");
  });
});
