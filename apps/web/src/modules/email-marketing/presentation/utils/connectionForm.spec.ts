import { describe, expect, it } from "vitest";
import { ErrorCodes } from "@pingo/shared-types";
import { AppError } from "@/core/errors/AppError";
import {
  connectionFailure,
  dailyLimitFailure,
  maskedKey,
  validateConnection,
} from "./connectionForm";

const DRAFT = {
  apiKey: "ms_abc",
  fromName: "Cuidda",
  fromEmail: "oi@cuidda.digital",
  replyTo: "",
};

describe("validateConnection", () => {
  it("takes a full draft", () => {
    expect(validateConnection(DRAFT, true)).toEqual({});
  });

  it("asks for an ms_ key only when the key is sent", () => {
    expect(validateConnection({ ...DRAFT, apiKey: "sk_x" }, true)).toEqual({
      apiKey: "connection.errors.apiKey",
    });
    expect(validateConnection({ ...DRAFT, apiKey: "" }, false)).toEqual({});
  });

  it("refuses a name that would break the From header, and bad e-mails", () => {
    expect(
      validateConnection(
        { ...DRAFT, fromName: 'A "B"', fromEmail: "x", replyTo: "y@" },
        true,
      ),
    ).toEqual({
      fromName: "connection.errors.fromNameChars",
      fromEmail: "connection.errors.email",
      replyTo: "connection.errors.email",
    });
  });
});

describe("connectionFailure", () => {
  it("puts a refused key on the key field", () => {
    expect(
      connectionFailure(
        new AppError("Chave recusada", ErrorCodes.EMAIL_PROVIDER_KEY_INVALID, 422),
      ),
    ).toEqual({ fields: { apiKey: "Chave recusada" }, sendingDomains: null });
  });

  it("puts a refused domain on the sender, with the domains that can send", () => {
    expect(
      connectionFailure(
        new AppError("Domínio", ErrorCodes.EMAIL_PROVIDER_DOMAIN_NOT_VERIFIED, 422, {
          sendingDomains: ["cuidda.digital"],
        }),
      ),
    ).toEqual({
      fields: { fromEmail: "Domínio" },
      sendingDomains: ["cuidda.digital"],
    });
  });

  it("maps a validation error to its fields, and leaves the rest to a toast", () => {
    expect(
      connectionFailure(
        new AppError("x", ErrorCodes.VALIDATION_ERROR, 422, {
          formErrors: [],
          fieldErrors: { fromEmail: ["E-mail inválido"] },
        }),
      ),
    ).toEqual({ fields: { fromEmail: "E-mail inválido" }, sendingDomains: null });
    expect(
      connectionFailure(new AppError("x", ErrorCodes.EMAIL_PROVIDER_UNAVAILABLE, 503)),
    ).toBeNull();
    expect(connectionFailure(new Error("x"))).toBeNull();
  });
});

describe("maskedKey", () => {
  it("shows only the last four", () => {
    expect(maskedKey("9f3a")).toBe("ms_••••9f3a");
  });
});

describe("dailyLimitFailure", () => {
  it("reads the plan's limit of a refused daily limit, and nothing else", () => {
    expect(
      dailyLimitFailure(
        new AppError("x", ErrorCodes.EMAIL_DAILY_LIMIT_ABOVE_PLAN, 422, { max: 500 }),
      ),
    ).toEqual({ max: 500 });
    expect(
      dailyLimitFailure(
        new AppError("x", ErrorCodes.VALIDATION_ERROR, 400, {
          fieldErrors: { dailyLimit: ["Mínimo 1."] },
        }),
      ),
    ).toEqual({ message: "Mínimo 1." });
    expect(dailyLimitFailure(new AppError("x", ErrorCodes.VALIDATION_ERROR, 400))).toBeNull();
    expect(dailyLimitFailure(new Error("x"))).toBeNull();
  });
});
