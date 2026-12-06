import {
  MAX_SIGNATURE_CANDIDATES,
  standardWebhookSignature,
  verifyStandardWebhook,
  webhookSecretKey,
} from "./standard-webhook-signature";

// The test vector of the Standard Webhooks reference libraries.
const SECRET = "whsec_MfKQ9r8GKYqrTwjUPD8ILPZIo2LaLaSw";
const ID = "msg_p5jXN8AQM9LWM0D4loKWxJek";
const TIMESTAMP = "1614265330";
const BODY = Buffer.from('{"test": 2432232314}');
const SIGNATURE = "g0hM9SsE+OTPJTGt/tmIKtSyZlE3uFJELVlNIOLJ1OE=";
const AT = new Date(Number(TIMESTAMP) * 1000);

const headers = (signature: string, timestamp = TIMESTAMP, id = ID) => ({
  id,
  timestamp,
  signature,
});

describe("standard webhook signature", () => {
  it("signs as the reference vector", () => {
    expect(standardWebhookSignature(SECRET, ID, TIMESTAMP, BODY)).toBe(
      SIGNATURE,
    );
    expect(webhookSecretKey(SECRET)).toEqual(
      Buffer.from("MfKQ9r8GKYqrTwjUPD8ILPZIo2LaLaSw", "base64"),
    );
  });

  it("verifies the vector, and any candidate of a rotation", () => {
    expect(
      verifyStandardWebhook(SECRET, headers(`v1,${SIGNATURE}`), BODY, AT),
    ).toBe("valid");
    expect(
      verifyStandardWebhook(
        SECRET,
        headers(
          `v1,AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA= v1,${SIGNATURE}`,
        ),
        BODY,
        AT,
      ),
    ).toBe("valid");
  });

  it("tries at most five candidates: a longer list is refused, even with the right one in it", () => {
    const wrong = "v1,AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=";
    const of = (count: number) =>
      [...Array<string>(count - 1).fill(wrong), `v1,${SIGNATURE}`].join(" ");
    expect(MAX_SIGNATURE_CANDIDATES).toBe(5);
    expect(verifyStandardWebhook(SECRET, headers(of(5)), BODY, AT)).toBe(
      "valid",
    );
    expect(verifyStandardWebhook(SECRET, headers(of(6)), BODY, AT)).toBe(
      "bad_signature",
    );
  });

  it("refuses other bytes, another id, another version, another secret", () => {
    const check = (
      body: Buffer,
      signature = `v1,${SIGNATURE}`,
      id = ID,
      secret = SECRET,
    ) =>
      verifyStandardWebhook(
        secret,
        headers(signature, TIMESTAMP, id),
        body,
        AT,
      );
    expect(check(Buffer.from('{"test":2432232314}'))).toBe("bad_signature");
    expect(check(BODY, `v1,${SIGNATURE}`, "msg_other")).toBe("bad_signature");
    expect(check(BODY, `v2,${SIGNATURE}`)).toBe("bad_signature");
    expect(check(BODY, "v1,")).toBe("bad_signature");
    expect(
      check(
        BODY,
        `v1,${SIGNATURE}`,
        ID,
        `whsec_${Buffer.alloc(24).toString("base64")}`,
      ),
    ).toBe("bad_signature");
  });

  it("refuses a timestamp more than five minutes away, either way", () => {
    const at = (seconds: number) => new Date(AT.getTime() + seconds * 1000);
    const sign = `v1,${SIGNATURE}`;
    expect(verifyStandardWebhook(SECRET, headers(sign), BODY, at(300))).toBe(
      "valid",
    );
    expect(verifyStandardWebhook(SECRET, headers(sign), BODY, at(301))).toBe(
      "stale",
    );
    expect(verifyStandardWebhook(SECRET, headers(sign), BODY, at(-301))).toBe(
      "stale",
    );
    expect(
      verifyStandardWebhook(SECRET, headers(sign, "16142653.3"), BODY, AT),
    ).toBe("stale");
  });

  it("says a missing header", () => {
    expect(
      verifyStandardWebhook(
        SECRET,
        { id: ID, timestamp: undefined, signature: `v1,${SIGNATURE}` },
        BODY,
        AT,
      ),
    ).toBe("missing_headers");
    expect(verifyStandardWebhook(SECRET, headers(""), BODY, AT)).toBe(
      "missing_headers",
    );
  });
});
