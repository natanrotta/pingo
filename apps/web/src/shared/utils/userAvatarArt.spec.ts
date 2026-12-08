import { AVATAR_REFS, USER_AVATAR_REFS } from "@pingo/shared-types";
import {
  USER_AVATAR_PALETTE_COUNT,
  userAvatarArt,
} from "@/shared/utils/userAvatarArt";

describe("userAvatarArt", () => {
  it("draws every ref of the gallery, each one different from the others", () => {
    const drawings = USER_AVATAR_REFS.map((ref) =>
      JSON.stringify(userAvatarArt(ref)),
    );
    expect(drawings).toHaveLength(30);
    expect(new Set(drawings).size).toBe(30);
  });

  it("draws the same avatar for the same ref", () => {
    expect(userAvatarArt("user-07")).toBe(userAvatarArt("user-07"));
    expect(userAvatarArt("user-07")).toMatchObject({
      ground: "userAvatar.6.ground",
      ink: "userAvatar.6.ink",
    });
  });

  it("uses only the pairs of colours of the theme, and all of them", () => {
    const grounds = new Set(
      USER_AVATAR_REFS.map((ref) => userAvatarArt(ref)?.ground),
    );
    expect(grounds.size).toBe(USER_AVATAR_PALETTE_COUNT);
    for (const ground of grounds) {
      expect(ground).toMatch(/^userAvatar\.(\d|1[01])\.ground$/);
    }
  });

  it("keeps the eyes inside the canvas", () => {
    for (const ref of USER_AVATAR_REFS) {
      const numbers = userAvatarArt(ref)!
        .eyes.split("Z")
        .filter(Boolean)
        .map((eye) => Number(/^M([\d.-]+)/.exec(eye)![1]));
      for (const left of numbers) expect(left).toBeGreaterThan(4);
    }
  });

  it("has no drawing for a contact's illustration, nor without a ref", () => {
    expect(userAvatarArt(AVATAR_REFS[0])).toBeNull();
    expect(userAvatarArt("user-31")).toBeNull();
    expect(userAvatarArt(null)).toBeNull();
    expect(userAvatarArt(undefined)).toBeNull();
  });
});
