import { isEmailTemplateWrite } from "./email-template-body";

describe("isEmailTemplateWrite", () => {
  it.each([
    ["POST", "/api/email-marketing/templates"],
    ["POST", "/api/email-marketing/templates/"],
    ["PATCH", "/api/email-marketing/templates/3f1c"],
  ])("leaves %s %s to the router's 1 MB parser", (method, path) => {
    expect(isEmailTemplateWrite({ method, path })).toBe(true);
  });

  it.each([
    ["GET", "/api/email-marketing/templates"],
    ["DELETE", "/api/email-marketing/templates/3f1c"],
    ["POST", "/api/email-marketing/templates/3f1c/test"],
    ["POST", "/api/email-marketing/templates/3f1c"],
    ["PATCH", "/api/email-marketing/templates/3f1c/test"],
    ["PUT", "/api/email-marketing/connection"],
    ["POST", "/api/contacts"],
  ])("gives %s %s the 10 KB parser", (method, path) => {
    expect(isEmailTemplateWrite({ method, path })).toBe(false);
  });
});
