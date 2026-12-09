import { AVATAR_REFS, USER_AVATAR_REFS } from "@pingo/shared-types";
import { userAvatarUrl } from "@/shared/utils/userAvatarImage";

describe("userAvatarUrl", () => {
  it("has a file for every ref of the gallery, each its own", () => {
    const urls = USER_AVATAR_REFS.map((ref) => userAvatarUrl(ref));
    expect(urls).toHaveLength(45);
    expect(urls.every(Boolean)).toBe(true);
    expect(new Set(urls).size).toBe(45);
    expect(userAvatarUrl("user-07")).toContain("user-07");
  });

  it("has none for a contact's illustration, nor without a ref", () => {
    expect(userAvatarUrl(AVATAR_REFS[0])).toBeNull();
    expect(userAvatarUrl("user-46")).toBeNull();
    expect(userAvatarUrl(null)).toBeNull();
    expect(userAvatarUrl(undefined)).toBeNull();
  });
});
