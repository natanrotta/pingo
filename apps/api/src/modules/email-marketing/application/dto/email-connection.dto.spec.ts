import type { z } from "zod";
import type {
  SaveEmailConnectionRequestDTO,
  UpdateEmailSenderRequestDTO,
} from "@pingo/shared-types";
import {
  SaveEmailConnectionDTOSchema,
  UpdateEmailSenderDTOSchema,
} from "./email-connection.dto";

const valid = {
  apiKey: "ms_live_abc123",
  fromName: "Cuidda",
  fromEmail: "contato@cuidda.digital",
};

describe("SaveEmailConnectionDTOSchema", () => {
  it("trims, with or without a reply-to", () => {
    expect(
      SaveEmailConnectionDTOSchema.parse({
        ...valid,
        apiKey: " ms_live_abc123 ",
        fromName: " Cuidda ",
      }),
    ).toEqual(valid);
    expect(
      SaveEmailConnectionDTOSchema.parse({ ...valid, replyTo: null }).replyTo,
    ).toBeNull();
    expect(
      SaveEmailConnectionDTOSchema.parse({ ...valid, replyTo: "a@b.com" })
        .replyTo,
    ).toBe("a@b.com");
  });

  it.each<Record<string, unknown>>([
    { ...valid, apiKey: "re_123" },
    { ...valid, apiKey: "ms_ has space" },
    { ...valid, apiKey: undefined },
    { ...valid, fromName: "" },
    { ...valid, fromName: 'Ev"il <x@y.com>' },
    { ...valid, fromName: "a\r\nBcc: x@y.com" },
    { ...valid, fromName: "x".repeat(121) },
    { ...valid, fromEmail: "not-an-email" },
    { ...valid, replyTo: "nope" },
    { ...valid, accountId: "x" },
  ])("refuses %j", (body) => {
    expect(SaveEmailConnectionDTOSchema.safeParse(body).success).toBe(false);
  });

  it("accepts exactly the body the shared contract declares", () => {
    expectTypeOf<
      z.input<typeof SaveEmailConnectionDTOSchema>
    >().toEqualTypeOf<SaveEmailConnectionRequestDTO>();
  });
});

describe("UpdateEmailSenderDTOSchema", () => {
  it("takes any field, and null clears the reply-to", () => {
    expect(UpdateEmailSenderDTOSchema.parse({ replyTo: null })).toEqual({
      replyTo: null,
    });
    expect(UpdateEmailSenderDTOSchema.parse({ fromName: "Ana" })).toEqual({
      fromName: "Ana",
    });
  });

  it("takes a whole daily limit of at least 1 alone, the plan's cap left to the use case", () => {
    expect(UpdateEmailSenderDTOSchema.parse({ dailyLimit: 50 })).toEqual({
      dailyLimit: 50,
    });
    expect(UpdateEmailSenderDTOSchema.parse({ dailyLimit: 1 })).toEqual({
      dailyLimit: 1,
    });
    for (const dailyLimit of [0, -5, 1.5, "50", null]) {
      expect(UpdateEmailSenderDTOSchema.safeParse({ dailyLimit }).success).toBe(
        false,
      );
    }
  });

  it("refuses an empty change, or the key", () => {
    expect(UpdateEmailSenderDTOSchema.safeParse({}).success).toBe(false);
    expect(
      UpdateEmailSenderDTOSchema.safeParse({ apiKey: "ms_x" }).success,
    ).toBe(false);
  });

  it("accepts exactly the body the shared contract declares", () => {
    expectTypeOf<
      z.input<typeof UpdateEmailSenderDTOSchema>
    >().toEqualTypeOf<UpdateEmailSenderRequestDTO>();
  });
});
