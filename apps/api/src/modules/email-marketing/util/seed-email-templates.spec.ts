import { sanitizeEmailHtml } from "./email-html-sanitizer";
import {
  SEED_DEMO_CONTACT,
  SEED_EMAIL_TEMPLATES,
} from "./seed-email-templates";

describe("SEED_EMAIL_TEMPLATES", () => {
  it.each(SEED_EMAIL_TEMPLATES.map((template) => [template.name, template]))(
    "%s passes the sanitizer as it is: nothing is stripped",
    (_name, template) => {
      expect(sanitizeEmailHtml(template.html)).toBe(template.html);
    },
  );

  it.each(SEED_EMAIL_TEMPLATES.map((template) => [template.name, template]))(
    "%s has a subject, a button link and no variables",
    (_name, template) => {
      expect(template.subject.trim()).not.toBe("");
      expect(template.html).toMatch(/<a href="https:\/\/example\.com[^"]*"/);
      expect(`${template.subject}${template.html}`).not.toMatch(/\{\{/);
    },
  );

  it("sends the demo contact's e-mail to a simulator, never a real person", () => {
    expect(SEED_DEMO_CONTACT.email).toBe("success@simulator.amazonses.com");
  });
});
