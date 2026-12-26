import { type NoticeEmail, renderNoticeEmail } from "./notice-email";

const notice: NoticeEmail = {
  locale: "en",
  subject: "Something stopped",
  brandTagline: "Pingo",
  headline: "Hi Bia",
  why: "The agent A & B stopped",
  highlight: "A & B",
  now: "Nothing goes out",
  cta: "See it",
  url: "https://app.example.com/ai",
  footer: "Bye",
  logoUrl: "https://app.example.com/logo.svg",
};

describe("renderNoticeEmail", () => {
  it("shows the name in bold, escaped, and as it is in the plain text", () => {
    const { subject, html, text } = renderNoticeEmail(notice);
    expect(subject).toBe("Something stopped");
    expect(html).toMatch(/The agent <strong[^>]*>A &amp; B<\/strong> stopped/);
    expect(html).toContain(notice.url);
    expect(text.split("\n\n")).toEqual([
      "Hi Bia",
      "The agent A & B stopped",
      "Nothing goes out",
      "See it: https://app.example.com/ai",
      "Bye",
    ]);
  });

  it("lets no value write HTML", () => {
    const { html } = renderNoticeEmail({
      ...notice,
      headline: "<img src=x>",
      why: "The agent <b>x</b> stopped",
      highlight: "<b>x</b>",
    });
    expect(html).not.toContain("<img src=x>");
    expect(html).not.toContain("<b>x</b>");
  });
});
