import { envSchema } from ".";
import { emailMarketingSchema } from "./email-marketing.schema";

const BASE = {
  DATABASE_URL: "postgresql://localhost:5432/test",
  JWT_SECRET: "0123456789abcdef0123456789abcdef",
  MESSAGE_ENCRYPTION_KEY: Buffer.alloc(32, 1).toString("base64"),
};

const issuesOf = (env: Record<string, string | undefined>): string[] =>
  envSchema
    .safeParse({ ...BASE, ...env })
    .error?.issues.map(({ path }) => String(path[0])) ?? [];

describe("emailMarketingSchema", () => {
  it("points at MillionSend by default", () => {
    expect(emailMarketingSchema.parse({})).toEqual({
      MILLIONSEND_API_URL: "https://api.millionsend.com",
    });
  });

  it("refuses plain http once deployed: every request carries a key", () => {
    const url = { MILLIONSEND_API_URL: "http://127.0.0.1:9999" };
    expect(issuesOf({ ...url, NODE_ENV: "local" })).toEqual([]);
    expect(issuesOf({ ...url, NODE_ENV: "production" })).toContain(
      "MILLIONSEND_API_URL",
    );
  });
});
