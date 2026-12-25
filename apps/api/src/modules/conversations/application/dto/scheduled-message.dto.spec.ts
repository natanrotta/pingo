import type { z } from "zod";
import type {
  CreateScheduledMessageRequestDTO,
  UpdateScheduledMessageRequestDTO,
} from "@pingo/shared-types";
import {
  CreateScheduledMessageDTOSchema,
  UpdateScheduledMessageDTOSchema,
} from "./scheduled-message.dto";

const AT = "2026-12-12T09:00:00-03:00";

describe("CreateScheduledMessageDTOSchema", () => {
  it("takes a text and an instant with its offset", () => {
    expect(
      CreateScheduledMessageDTOSchema.parse({
        body: "  Bom dia!  ",
        scheduledAt: AT,
      }),
    ).toEqual({
      body: "Bom dia!",
      scheduledAt: new Date("2026-12-12T12:00:00.000Z"),
      cancelOnReply: false,
    });
  });

  it("needs both fields", () => {
    expect(
      CreateScheduledMessageDTOSchema.safeParse({ body: "oi" }).success,
    ).toBe(false);
    expect(
      CreateScheduledMessageDTOSchema.safeParse({ scheduledAt: AT }).success,
    ).toBe(false);
  });

  it("refuses an empty text and one over 4096 characters", () => {
    const parse = (body: string) =>
      CreateScheduledMessageDTOSchema.safeParse({ body, scheduledAt: AT })
        .success;
    expect(parse("   ")).toBe(false);
    expect(parse("a".repeat(4096))).toBe(true);
    expect(parse("a".repeat(4097))).toBe(false);
  });

  it("refuses a time without an offset, and what is no time", () => {
    const parse = (scheduledAt: string) =>
      CreateScheduledMessageDTOSchema.safeParse({ body: "oi", scheduledAt })
        .success;
    expect(parse("2026-12-12T09:00:00")).toBe(false);
    expect(parse("amanhã")).toBe(false);
  });

  it("refuses a field it does not know", () => {
    expect(
      CreateScheduledMessageDTOSchema.safeParse({
        body: "oi",
        scheduledAt: AT,
        chatId: "x",
      }).success,
    ).toBe(false);
  });

  it("is what the web sends", () => {
    expectTypeOf<
      z.input<typeof CreateScheduledMessageDTOSchema>
    >().toEqualTypeOf<CreateScheduledMessageRequestDTO>();
  });
});

describe("UpdateScheduledMessageDTOSchema", () => {
  it("takes the text, the time, or both", () => {
    expect(UpdateScheduledMessageDTOSchema.parse({ body: " oi " })).toEqual({
      body: "oi",
    });
    expect(UpdateScheduledMessageDTOSchema.parse({ scheduledAt: AT })).toEqual({
      scheduledAt: new Date("2026-12-12T12:00:00.000Z"),
    });
    expect(
      UpdateScheduledMessageDTOSchema.safeParse({ body: "oi", scheduledAt: AT })
        .success,
    ).toBe(true);
  });

  it("takes the cancel on a reply alone", () => {
    expect(
      UpdateScheduledMessageDTOSchema.parse({ cancelOnReply: true }),
    ).toEqual({ cancelOnReply: true });
  });

  it("needs at least one of them", () => {
    expect(UpdateScheduledMessageDTOSchema.safeParse({}).success).toBe(false);
  });

  it("refuses an empty text and a field it does not know", () => {
    expect(
      UpdateScheduledMessageDTOSchema.safeParse({ body: " " }).success,
    ).toBe(false);
    expect(
      UpdateScheduledMessageDTOSchema.safeParse({ body: "oi", status: "SENT" })
        .success,
    ).toBe(false);
  });

  it("is what the web sends", () => {
    expectTypeOf<
      z.input<typeof UpdateScheduledMessageDTOSchema>
    >().toEqualTypeOf<UpdateScheduledMessageRequestDTO>();
  });
});
