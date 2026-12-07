import { AVATAR_REFS } from "@pingo/shared-types";
import {
  avatarIllustrationUrl,
  groupAvatarRefs,
} from "@/shared/utils/avatarIllustration";

describe("avatarIllustrationUrl", () => {
  it("has a file for every ref of the catalog", () => {
    for (const ref of AVATAR_REFS) {
      expect(avatarIllustrationUrl(ref)).toMatch(/avatar-\d{2}\.svg/);
    }
  });

  it("gives none for no ref or an unknown one", () => {
    expect(avatarIllustrationUrl(null)).toBeNull();
    expect(avatarIllustrationUrl("avatar-99")).toBeNull();
  });
});

describe("groupAvatarRefs", () => {
  it("gives three different refs, the same for the same group", () => {
    for (const seed of ["g1", "g2", "1203630@g.us", ""]) {
      const refs = groupAvatarRefs(seed);
      expect(refs).toHaveLength(3);
      expect(new Set(refs).size).toBe(3);
      expect(groupAvatarRefs(seed)).toEqual(refs);
    }
  });

  it("varies between groups", () => {
    const stacks = new Set(
      Array.from({ length: 20 }, (_, i) =>
        groupAvatarRefs(`group-${i}`).join(),
      ),
    );
    expect(stacks.size).toBeGreaterThan(10);
  });
});
