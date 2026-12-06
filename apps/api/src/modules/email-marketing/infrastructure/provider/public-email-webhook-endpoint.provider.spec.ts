import {
  EMAIL_WEBHOOK_PATH,
  PublicEmailWebhookEndpoint,
} from "./public-email-webhook-endpoint.provider";

describe("PublicEmailWebhookEndpoint", () => {
  it("is the connection's path under a public https base", () => {
    expect(
      new PublicEmailWebhookEndpoint("https://api.pingo.app/").urlFor("c-1"),
    ).toBe(`https://api.pingo.app${EMAIL_WEBHOOK_PATH}/c-1`);
  });

  it.each([
    "http://localhost:4444",
    "http://api.pingo.app",
    "https://localhost",
    "https://127.0.0.1",
    "https://dev.localhost",
  ])("has no URL MillionSend can reach with %s", (base) => {
    expect(new PublicEmailWebhookEndpoint(base).urlFor("c-1")).toBeNull();
  });
});
