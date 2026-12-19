import { expect, it } from "vitest";
import { PLATFORM_FEATURES } from "@pingo/shared-types";
import en from "../shared/i18n/locales/en/settings.json";
import es from "../shared/i18n/locales/es/settings.json";
import pt from "../shared/i18n/locales/pt-BR/settings.json";

it("keeps feature labels in sync with the shared catalog", () => {
  for (const locale of [en, es, pt]) {
    expect(Object.keys(locale.features).sort()).toEqual(
      [...PLATFORM_FEATURES].sort(),
    );
    expect(
      Object.values(locale.features).every((label) => label.trim().length > 0),
    ).toBe(true);
  }
});

it("keeps shared UI independent of application and module imports", () => {
  const sources = import.meta.glob<string>(
    ["../shared/**/*.{ts,tsx}", "!../shared/**/*.spec.*"],
    { query: "?raw", import: "default", eager: true },
  );
  expect(Object.keys(sources).length).toBeGreaterThan(0);
  expect(
    Object.keys(sources).filter((file) =>
      /(?:from\s*|import\s*\(?\s*)["'](?:@\/|(?:\.\.\/)+)(?:app|modules)\//.test(
        sources[file]!,
      ),
    ),
  ).toEqual([]);
});

it("keeps pilot repositories and query policies out of presentation", () => {
  const sources = import.meta.glob<string>(
    [
      "../modules/{contacts,pipeline}/presentation/**/*.{ts,tsx}",
      "!**/*.spec.*",
    ],
    { query: "?raw", import: "default", eager: true },
  );
  for (const module of ["contacts", "pipeline"]) {
    expect(
      Object.keys(sources).some((file) => file.includes("/" + module + "/")),
    ).toBe(true);
  }
  expect(
    Object.keys(sources).filter((file) =>
      /["'](?:@tanstack\/react-query|@\/core\/(?:di\/repositories|query\/queryKeys)|[^"']*\/infrastructure\/)/.test(
        sources[file]!,
      ),
    ),
  ).toEqual([]);
});
