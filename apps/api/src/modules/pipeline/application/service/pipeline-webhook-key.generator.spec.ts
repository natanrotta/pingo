import {
  isWebhookPublicId,
  newWebhookPublicId,
  newWebhookToken,
} from "./pipeline-webhook-key.generator";

describe("pipeline webhook keys", () => {
  it("makes a public id of `wh_` and 16 base62, a new one each time", () => {
    const ids = Array.from({ length: 50 }, newWebhookPublicId);
    for (const id of ids) {
      expect(id).toMatch(/^wh_[0-9A-Za-z]{16}$/);
      expect(isWebhookPublicId(id)).toBe(true);
    }
    expect(new Set(ids).size).toBe(50);
  });

  it("makes a token of `whsec_` and 24 base62", () => {
    expect(newWebhookToken()).toMatch(/^whsec_[0-9A-Za-z]{24}$/);
    expect(newWebhookToken()).not.toBe(newWebhookToken());
  });

  it("tells a public id from anything else", () => {
    expect(isWebhookPublicId("wh_short")).toBe(false);
    expect(isWebhookPublicId("wh_0123456789abcdef0")).toBe(false);
    expect(isWebhookPublicId("xx_0123456789abcdef")).toBe(false);
    expect(isWebhookPublicId("wh_0123456789abcde-")).toBe(false);
  });
});
