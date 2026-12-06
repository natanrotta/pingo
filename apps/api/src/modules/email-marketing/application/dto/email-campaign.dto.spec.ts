import type { z } from "zod";
import type {
  CreateEmailCampaignRequestDTO,
  EmailAbTakenRequestDTO,
  PreviewEmailAudienceRequestDTO,
  RenameEmailAbTestRequestDTO,
  ScheduleEmailCampaignRequestDTO,
  SplitEmailAbTestRequestDTO,
  UpdateEmailCampaignRequestDTO,
} from "@pingo/shared-types";
import {
  CreateEmailCampaignDTOSchema,
  EmailAbTakenDTOSchema,
  EmailAudienceSchema,
  ListEmailCampaignsQuerySchema,
  ListEmailRecipientsQuerySchema,
  PreviewEmailAudienceDTOSchema,
  RenameEmailAbTestDTOSchema,
  ScheduleEmailCampaignDTOSchema,
  SplitEmailAbTestDTOSchema,
  UpdateEmailCampaignDTOSchema,
} from "./email-campaign.dto";

const ID = "6f1b3a52-1c1e-4a5e-9a51-0f8a3c1b2d3e";
const OTHER = "8a2c4b63-2d2f-4b6f-8b62-1a9b4d2c3e4f";

const valid = {
  name: " Convite clínicas ",
  templateId: ID,
  audience: { kind: "contacts", contactIds: [ID, ID, OTHER] },
  action: "draft",
} as const;

describe("EmailAudienceSchema", () => {
  it("takes contacts one by one, without repeats", () => {
    expect(
      EmailAudienceSchema.parse({ kind: "contacts", contactIds: [ID, ID] }),
    ).toEqual({ kind: "contacts", contactIds: [ID] });
    expect(
      EmailAudienceSchema.safeParse({ kind: "contacts", contactIds: [] })
        .success,
    ).toBe(false);
    expect(
      EmailAudienceSchema.safeParse({
        kind: "contacts",
        contactIds: Array.from({ length: 1001 }, () => ID),
      }).success,
    ).toBe(false);
    expect(
      EmailAudienceSchema.safeParse({ kind: "contacts", contactIds: ["x"] })
        .success,
    ).toBe(false);
  });

  it("takes a filter of the contacts list, any tag by default", () => {
    expect(
      EmailAudienceSchema.parse({ kind: "filter", search: " ana " }),
    ).toEqual({ kind: "filter", search: "ana", tagMatch: "any" });
    expect(
      EmailAudienceSchema.parse({
        kind: "filter",
        tagIds: [ID, ID],
        tagMatch: "all",
      }),
    ).toEqual({ kind: "filter", tagIds: [ID], tagMatch: "all" });
    expect(
      EmailAudienceSchema.safeParse({ kind: "filter", tagMatch: "some" })
        .success,
    ).toBe(false);
    expect(EmailAudienceSchema.safeParse({ kind: "everyone" }).success).toBe(
      false,
    );
    expect(
      EmailAudienceSchema.safeParse({ kind: "filter", extra: 1 }).success,
    ).toBe(false);
  });
});

describe("CreateEmailCampaignDTOSchema", () => {
  it("trims the name and takes a draft", () => {
    expect(CreateEmailCampaignDTOSchema.parse(valid)).toEqual({
      ...valid,
      name: "Convite clínicas",
      audience: { kind: "contacts", contactIds: [ID, OTHER] },
    });
  });

  it("a schedule has its time, and only a schedule", () => {
    const at = "2026-03-10T09:00:00-03:00";
    expect(
      CreateEmailCampaignDTOSchema.parse({
        ...valid,
        action: "schedule",
        scheduledAt: at,
      }).scheduledAt,
    ).toEqual(new Date("2026-03-10T12:00:00Z"));
    expect(
      CreateEmailCampaignDTOSchema.safeParse({ ...valid, action: "schedule" })
        .success,
    ).toBe(false);
    expect(
      CreateEmailCampaignDTOSchema.safeParse({ ...valid, scheduledAt: at })
        .success,
    ).toBe(false);
    expect(
      CreateEmailCampaignDTOSchema.safeParse({
        ...valid,
        action: "schedule",
        scheduledAt: "amanhã",
      }).success,
    ).toBe(false);
  });

  it("is a variation of an existing test or of a new one", () => {
    expect(
      CreateEmailCampaignDTOSchema.parse({ ...valid, abTest: { id: ID } })
        .abTest,
    ).toEqual({ id: ID });
    expect(
      CreateEmailCampaignDTOSchema.parse({
        ...valid,
        abTest: { name: " Teste " },
      }).abTest,
    ).toEqual({ name: "Teste" });
    expect(
      CreateEmailCampaignDTOSchema.parse({ ...valid, abTest: null }).abTest,
    ).toBeNull();
    expect(
      CreateEmailCampaignDTOSchema.safeParse({
        ...valid,
        abTest: { id: ID, name: "x" },
      }).success,
    ).toBe(false);
    expect(
      CreateEmailCampaignDTOSchema.safeParse({ ...valid, abTest: { name: "" } })
        .success,
    ).toBe(false);
  });

  it("refuses a missing or invalid field", () => {
    for (const body of [
      { ...valid, name: " " },
      { ...valid, name: "x".repeat(121) },
      { ...valid, templateId: "t-1" },
      { ...valid, action: "send" },
      { ...valid, accountId: ID },
    ]) {
      expect(CreateEmailCampaignDTOSchema.safeParse(body).success).toBe(false);
    }
  });

  it("matches the wire DTOs", () => {
    expectTypeOf<
      z.input<typeof CreateEmailCampaignDTOSchema>
    >().toEqualTypeOf<CreateEmailCampaignRequestDTO>();
    expectTypeOf<
      z.input<typeof UpdateEmailCampaignDTOSchema>
    >().toEqualTypeOf<UpdateEmailCampaignRequestDTO>();
    expectTypeOf<
      z.input<typeof ScheduleEmailCampaignDTOSchema>
    >().toEqualTypeOf<ScheduleEmailCampaignRequestDTO>();
    expectTypeOf<
      z.input<typeof PreviewEmailAudienceDTOSchema>
    >().toEqualTypeOf<PreviewEmailAudienceRequestDTO>();
    expectTypeOf<
      z.input<typeof RenameEmailAbTestDTOSchema>
    >().toEqualTypeOf<RenameEmailAbTestRequestDTO>();
    expectTypeOf<
      z.input<typeof SplitEmailAbTestDTOSchema>
    >().toEqualTypeOf<SplitEmailAbTestRequestDTO>();
    expectTypeOf<
      z.input<typeof EmailAbTakenDTOSchema>
    >().toEqualTypeOf<EmailAbTakenRequestDTO>();
  });
});

describe("the other campaign schemas", () => {
  it("updates what is given", () => {
    expect(UpdateEmailCampaignDTOSchema.parse({})).toEqual({});
    expect(UpdateEmailCampaignDTOSchema.parse({ name: " B " })).toEqual({
      name: "B",
    });
    expect(
      UpdateEmailCampaignDTOSchema.safeParse({ status: "SENDING" }).success,
    ).toBe(false);
  });

  it("filters and pages", () => {
    expect(ListEmailCampaignsQuerySchema.parse({ status: "SENDING" })).toEqual({
      status: "SENDING",
    });
    expect(
      ListEmailCampaignsQuerySchema.safeParse({ status: "SENT" }).success,
    ).toBe(false);
    expect(ListEmailRecipientsQuerySchema.parse({})).toEqual({ limit: 50 });
    expect(
      ListEmailRecipientsQuerySchema.parse({
        status: "SKIPPED",
        cursor: ID,
        limit: "20",
      }),
    ).toEqual({ status: "SKIPPED", cursor: ID, limit: 20 });
    expect(
      ListEmailRecipientsQuerySchema.parse({ engaged: "clicked" }),
    ).toEqual({ engaged: "clicked", limit: 50 });
    expect(
      ListEmailRecipientsQuerySchema.safeParse({ engaged: "unsubscribed" })
        .success,
    ).toBe(false);
    expect(
      ListEmailRecipientsQuerySchema.safeParse({ limit: "101" }).success,
    ).toBe(false);
    expect(
      ListEmailRecipientsQuerySchema.safeParse({ cursor: "x" }).success,
    ).toBe(false);
  });

  it("schedules, renames, splits and asks who is taken", () => {
    expect(
      ScheduleEmailCampaignDTOSchema.safeParse({ scheduledAt: "x" }).success,
    ).toBe(false);
    expect(RenameEmailAbTestDTOSchema.parse({ name: " T " })).toEqual({
      name: "T",
    });
    expect(
      SplitEmailAbTestDTOSchema.parse({ audience: { kind: "filter" } }),
    ).toEqual({ audience: { kind: "filter", tagMatch: "any" } });
    expect(
      EmailAbTakenDTOSchema.parse({ contactIds: [ID, ID], campaignId: OTHER }),
    ).toEqual({ contactIds: [ID], campaignId: OTHER });
    expect(
      EmailAbTakenDTOSchema.safeParse({
        contactIds: Array.from({ length: 101 }, () => ID),
      }).success,
    ).toBe(false);
    expect(
      PreviewEmailAudienceDTOSchema.safeParse({
        audience: { kind: "filter" },
        abTestId: "x",
      }).success,
    ).toBe(false);
  });
});
