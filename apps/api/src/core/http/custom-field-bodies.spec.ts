import { CUSTOM_FIELD_BODIES } from "./custom-field-bodies";

const isLarge = (path: string) =>
  CUSTOM_FIELD_BODIES.some((pattern) => pattern.test(path));

describe("CUSTOM_FIELD_BODIES", () => {
  it.each([
    "/api/custom-fields/templates",
    "/api/custom-fields/templates/t1",
    "/api/contacts",
    "/api/pipeline/pipelines/p1/deals",
    "/api/contacts/c1/custom-fields/values",
    "/api/pipeline/deals/d1/custom-fields/values",
  ])("gives %s the larger parser", (path) => {
    expect(isLarge(path)).toBe(true);
  });

  it.each([
    "/api/contacts/c1",
    "/api/contacts/bulk",
    "/api/pipeline/deals/d1",
    "/api/pipeline/pipelines/p1",
    "/api/contacts/c1/custom-fields/templates",
  ])("leaves %s with the default one", (path) => {
    expect(isLarge(path)).toBe(false);
  });
});
