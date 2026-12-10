import { createHash } from "node:crypto";
import { isCodeChallenge, verifiesChallenge } from "./pkce";

const verifier = "dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk";
const challenge = createHash("sha256").update(verifier).digest("base64url");

describe("PKCE (S256)", () => {
  it("matches the example of RFC 7636, appendix B", () => {
    expect(challenge).toBe("E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM");
    expect(verifiesChallenge(verifier, challenge)).toBe(true);
  });

  it("refuses another verifier", () => {
    expect(verifiesChallenge(`${verifier}x`, challenge)).toBe(false);
  });

  it("refuses the challenge itself as the verifier (the plain method)", () => {
    expect(verifiesChallenge(challenge, challenge)).toBe(false);
  });

  it.each(["", "short", "a".repeat(129), `${"a".repeat(42)} `])(
    "refuses a verifier outside RFC 7636: %j",
    (value) => {
      expect(verifiesChallenge(value, challenge)).toBe(false);
    },
  );

  it("knows the shape of an S256 challenge", () => {
    expect(isCodeChallenge(challenge)).toBe(true);
    expect(isCodeChallenge(verifier.slice(0, 42))).toBe(false);
    expect(isCodeChallenge(`${challenge}=`)).toBe(false);
  });
});
