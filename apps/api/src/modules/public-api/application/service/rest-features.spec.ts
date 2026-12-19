import { restFeatures } from "./rest-features";
describe("REST authorization", () => {
  it.each([
    ["/agents", "AI_ACTIONS"],
    ["/agents/assistant", "AI_ACTIONS"],
    ["/contacts/import", "CONTACT_IMPORTS"],
    ["/contacts/tag", "TAGS"],
    ["/devices/d/chats/list", "INBOX"],
    ["/devices/d/messages/m/media", "INBOX"],
    ["/devices/d/updates", "INBOX"],
    ["/devices/d/templates", "TEMPLATES"],
    ["/devices/d/interactions/list", "INSTAGRAM_INTERACTIONS"],
  ])("requires the resource grant for %s", (url, grant) => {
    expect(restFeatures(url)).toEqual(
      expect.arrayContaining(["PUBLIC_API", grant]),
    );
  });
  it("refuses unmapped resources", () => {
    expect(restFeatures("/devices/d/new")).toBeNull();
    expect(restFeatures("/contacts/list-extra")).toBeNull();
  });
});
