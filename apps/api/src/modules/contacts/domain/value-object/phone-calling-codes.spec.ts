import { readFileSync } from "node:fs";
import path from "node:path";
import metadata from "libphonenumber-js/metadata.min.json";

/** The codes `phone_calling_code` (the baseline migration) knows. */
const migrationCodes = (): string[] => {
  const sql = readFileSync(
    path.resolve(
      __dirname,
      "../../../../../prisma/migrations/20270109000000_baseline/migration.sql",
    ),
    "utf8",
  );
  const body = sql.slice(
    sql.indexOf("CREATE FUNCTION public.phone_calling_code"),
    sql.indexOf("CREATE FUNCTION public.release_deleted_chats"),
  );
  const list = body.slice(body.indexOf("ARRAY["), body.indexOf("]) AS code"));
  return [...list.matchAll(/'(\d+)'/g)].map(([, code]) => code!);
};

describe("phone_calling_code", () => {
  it("knows every calling code of libphonenumber-js, the non-geographic ones too", () => {
    const known = [
      ...Object.keys(metadata.country_calling_codes),
      ...Object.keys(metadata.nonGeographic ?? {}),
    ];
    expect([...new Set(migrationCodes())].sort()).toEqual(
      [...new Set(known)].sort(),
    );
  });

  it("has codes that are no prefix of one another, so one at most matches", () => {
    const codes = migrationCodes();
    const clashes = codes.filter((code) =>
      codes.some((other) => other !== code && other.startsWith(code)),
    );
    expect(clashes).toEqual([]);
  });
});
