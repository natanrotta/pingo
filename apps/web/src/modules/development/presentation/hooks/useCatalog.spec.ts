import { describe, expect, it } from "vitest";
import { catalog } from "./useCatalog";

describe("component catalog", () => {
  it("keeps one canonical entry for each shared component and a real example for each route", async () => {
    const components = import.meta.glob<string>(
      [
        "/src/shared/components/**/*.tsx",
        "!**/*.spec.tsx",
        "!**/*.catalog.tsx",
        "!**/components/catalog/**",
      ],
      { query: "?raw", import: "default", eager: true },
    );
    const names = Object.values(components).flatMap((source) =>
      Array.from(
        source.matchAll(
          /^export (?:function|class|const) ([A-Z][A-Za-z0-9]*[a-z][A-Za-z0-9]*)\b/gm,
        ),
        (match) => match[1],
      ),
    );
    const records = catalog.flatMap((entry) => entry.components);
    expect(names.length).toBeGreaterThan(0);
    expect(new Set(names).size).toBe(names.length);
    expect(new Set(catalog.map((entry) => entry.id)).size).toBe(catalog.length);
    expect(new Set(records).size).toBe(records.length);
    expect(records.sort()).toEqual(
      [...names, "Button", "Tipografia", "Cores", "Sombras", "icons"].sort(),
    );
    for (const entry of catalog) {
      expect(entry.id).toMatch(/^[a-z0-9-]+$/);
      expect(entry.rule.trim()).not.toBe("");
      expect(await entry.loadSource()).toContain("Preview:");
    }
  });
  it("keeps reusable controls in shared and out of screen-local copies", () => {
    const screens = import.meta.glob<string>(
      [
        "/src/{app,modules}/**/*.tsx",
        "!**/*.spec.tsx",
        "!**/modules/development/**",
      ],
      { query: "?raw", import: "default", eager: true },
    );
    const shared = new Set(catalog.flatMap((entry) => entry.components));
    const violations: string[] = [];
    for (const [path, code] of Object.entries(screens)) {
      for (const [, name] of code.matchAll(
        /^(?:export )?(?:function|class|const) ([A-Z]\w+)\b/gm,
      )) {
        if (shared.has(name)) violations.push(`${path} duplicates ${name}`);
      }
      if (/<Spinner\b|<NativeSelectRoot\b|window\.confirm\(/.test(code)) {
        violations.push(
          `${path} bypasses LoadingIndicator, SelectField or ConfirmDialog`,
        );
      }
    }
    expect(Object.keys(screens).length).toBeGreaterThan(0);
    expect(violations).toEqual([]);
  });

  it("counts product imports and excludes tests and the gallery", async () => {
    const { default: usage } = await import("virtual:pingo-guide-usage");
    expect(usage.DataTable).toEqual(
      expect.arrayContaining(["contacts", "team"]),
    );
    expect(usage.RoundCheck).toEqual(
      expect.arrayContaining(["email-marketing", "pipeline"]),
    );
    expect(Object.values(usage).flat()).not.toContain("development");
  });
});
