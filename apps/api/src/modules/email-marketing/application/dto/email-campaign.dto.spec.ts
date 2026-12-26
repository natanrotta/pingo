import type { z } from "zod";
import type {
  CreateEmailCampaignRequestDTO,
  ListEmailRecipientsRequestDTO,
  PreviewEmailAudienceRequestDTO,
  ScheduleEmailCampaignRequestDTO,
  UpdateEmailCampaignRequestDTO,
} from "@pingo/shared-types";
import {
  CreateEmailCampaignDTOSchema,
  EmailAudienceSchema,
  ListEmailCampaignsQuerySchema,
  ListEmailRecipientsQuerySchema,
  PreviewEmailAudienceDTOSchema,
  ScheduleEmailCampaignDTOSchema,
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

  it("filters by the campaigns a contact was in or not, as the contacts list", () => {
    expect(
      EmailAudienceSchema.parse({
        kind: "filter",
        campaigns: {
          participated: [ID, ID],
          notParticipated: [OTHER],
          opened: [ID],
          clicked: [ID, ID],
        },
      }),
    ).toEqual({
      kind: "filter",
      tagMatch: "any",
      campaigns: {
        participated: [ID],
        notParticipated: [OTHER],
        opened: [ID],
        clicked: [ID],
      },
    });
    for (const campaigns of [
      { participated: [] },
      { participated: ["x"] },
      { notParticipated: Array.from({ length: 21 }, () => ID) },
      { opened: ["x"] },
      { delivered: [ID] },
    ]) {
      expect(
        EmailAudienceSchema.safeParse({ kind: "filter", campaigns }).success,
      ).toBe(false);
    }
    expect(
      EmailAudienceSchema.safeParse({
        kind: "contacts",
        contactIds: [ID],
        campaigns: { participated: [ID] },
      }).success,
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

  it("refuses an A/B test, which no longer exists", () => {
    expect(
      CreateEmailCampaignDTOSchema.safeParse({ ...valid, abTest: { id: ID } })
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
    expect(ListEmailRecipientsQuerySchema.parse({ event: "CLICKED" })).toEqual({
      event: "CLICKED",
      limit: 50,
    });
    expect(
      ListEmailRecipientsQuerySchema.parse({
        search: "  Ana ",
        status: "SENT",
      }),
    ).toEqual({ search: "Ana", status: "SENT", limit: 50 });
    expect(ListEmailRecipientsQuerySchema.parse({ search: "   " })).toEqual({
      limit: 50,
    });
    expect(
      ListEmailRecipientsQuerySchema.safeParse({ search: "x".repeat(101) })
        .success,
    ).toBe(false);
    expect(
      ListEmailRecipientsQuerySchema.safeParse({ event: "clicked" }).success,
    ).toBe(false);
    expect(
      ListEmailRecipientsQuerySchema.safeParse({ limit: "101" }).success,
    ).toBe(false);
    expect(
      ListEmailRecipientsQuerySchema.safeParse({ cursor: "x" }).success,
    ).toBe(false);
  });

  it("takes exactly the recipients query the shared contract declares", () => {
    // `limit` arrives as a query string, so the schema's input is wider.
    expectTypeOf<ListEmailRecipientsRequestDTO>().toExtend<
      z.input<typeof ListEmailRecipientsQuerySchema>
    >();
    expectTypeOf<
      keyof z.input<typeof ListEmailRecipientsQuerySchema>
    >().toEqualTypeOf<keyof ListEmailRecipientsRequestDTO>();
  });

  it("schedules and previews an audience", () => {
    expect(
      ScheduleEmailCampaignDTOSchema.safeParse({ scheduledAt: "x" }).success,
    ).toBe(false);
    expect(
      PreviewEmailAudienceDTOSchema.parse({ audience: { kind: "filter" } }),
    ).toEqual({ audience: { kind: "filter", tagMatch: "any" } });
    expect(
      PreviewEmailAudienceDTOSchema.safeParse({
        audience: { kind: "filter" },
        abTestId: ID,
      }).success,
    ).toBe(false);
  });
});
