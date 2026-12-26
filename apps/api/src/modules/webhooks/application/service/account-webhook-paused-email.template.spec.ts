import { renderAccountWebhookPausedEmail } from "./account-webhook-paused-email.template";

const vars = {
  userName: "Bia",
  host: "hooks.example.com",
  reason: "failures" as const,
  failures: 20,
  settingsUrl: "https://app.example.com/settings?tab=webhooks",
  logoUrl: "https://app.example.com/pingo-icon.svg",
};

describe("renderAccountWebhookPausedEmail", () => {
  it.each([
    ["pt-BR", "não aceitou 20 entregas seguidas"],
    ["en", "did not accept 20 deliveries in a row"],
    ["es", "no aceptó 20 entregas seguidas"],
  ])("tells in %s why it stopped and where to go", (locale, why) => {
    const { html, text } = renderAccountWebhookPausedEmail({ ...vars, locale });
    expect(html).toContain(`lang="${locale}"`);
    expect(html).toContain(vars.settingsUrl);
    expect(text).toContain(why);
    expect(text).toContain(vars.host);
    expect(text).not.toContain("<");
  });

  it("tells an address that is gone from one that fails", () => {
    const { text } = renderAccountWebhookPausedEmail({
      ...vars,
      reason: "gone",
    });
    expect(text).toContain("não existe mais (410)");
  });

  it("escapes a name", () => {
    const { html } = renderAccountWebhookPausedEmail({
      ...vars,
      userName: "<img src=x>",
    });
    expect(html).not.toContain("<img src=x>");
  });
});
