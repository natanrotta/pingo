import {
  AuthorizationParamsSchema,
  ConsentDecisionDTOSchema,
  ConsentPreviewDTOSchema,
  TokenRequestSchema,
} from "./oauth.dto";

const AGENT_ID = "3f0c8f5e-5a9b-4b6e-9d57-0d5a3a1f2b11";

describe("AuthorizationParamsSchema", () => {
  it("takes the request as it comes: nothing is required here", () => {
    expect(AuthorizationParamsSchema.parse({})).toEqual({});
    expect(
      AuthorizationParamsSchema.parse({
        client_id: "c",
        state: "s",
        unknown: "dropped",
      }),
    ).toEqual({ client_id: "c", state: "s" });
  });

  it("refuses a parameter sent twice, and one too long", () => {
    expect(
      AuthorizationParamsSchema.safeParse({ redirect_uri: ["a", "b"] }).success,
    ).toBe(false);
    expect(
      AuthorizationParamsSchema.safeParse({ state: "s".repeat(2001) }).success,
    ).toBe(false);
  });
});

describe("the consent bodies", () => {
  it("a preview is only the parameters", () => {
    expect(ConsentPreviewDTOSchema.safeParse({ params: {} }).success).toBe(
      true,
    );
    expect(
      ConsentPreviewDTOSchema.safeParse({ params: {}, accountId: "x" }).success,
    ).toBe(false);
  });

  it("an approval names its agent; a refusal needs none", () => {
    expect(
      ConsentDecisionDTOSchema.safeParse({ params: {}, decision: "approve" })
        .success,
    ).toBe(false);
    expect(
      ConsentDecisionDTOSchema.safeParse({
        params: {},
        decision: "approve",
        agentId: AGENT_ID,
      }).success,
    ).toBe(true);
    expect(
      ConsentDecisionDTOSchema.safeParse({ params: {}, decision: "deny" })
        .success,
    ).toBe(true);
  });

  it("refuses another decision, an agent id that is no id, and extra fields", () => {
    for (const body of [
      { params: {}, decision: "maybe" },
      { params: {}, decision: "approve", agentId: "sdr-bot" },
      { params: {}, decision: "deny", userId: "someone-else" },
    ]) {
      expect(ConsentDecisionDTOSchema.safeParse(body).success).toBe(false);
    }
  });
});

describe("TokenRequestSchema", () => {
  const code = {
    grant_type: "authorization_code",
    code: "pgc_x",
    client_id: "mcp_x",
    code_verifier: "v".repeat(43),
  };

  it("reads the two grants", () => {
    expect(TokenRequestSchema.safeParse(code).success).toBe(true);
    expect(
      TokenRequestSchema.safeParse({
        grant_type: "refresh_token",
        refresh_token: "pgr_x",
        client_id: "mcp_x",
      }).success,
    ).toBe(true);
  });

  it("an exchange without the PKCE verifier is no exchange", () => {
    expect(
      TokenRequestSchema.safeParse({ ...code, code_verifier: undefined })
        .success,
    ).toBe(false);
  });

  it.each(["implicit", "password", "client_credentials", undefined])(
    "knows no grant %s",
    (grant_type) => {
      expect(
        TokenRequestSchema.safeParse({ ...code, grant_type }).success,
      ).toBe(false);
    },
  );

  it("drops a client secret: there is none to check", () => {
    expect(
      TokenRequestSchema.parse({ ...code, client_secret: "s" }),
    ).not.toHaveProperty("client_secret");
  });
});
