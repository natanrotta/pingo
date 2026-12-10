import {
  DevicesStatsArgsSchema,
  MAX_MESSAGES_REPORT_DAYS,
  MAX_REPORT_DAYS,
  MAX_UNANSWERED_CHATS,
  ReportsEmailCampaignsArgsSchema,
  ReportsPipelineArgsSchema,
  ReportsResponseTimeArgsSchema,
  ReportsUnansweredArgsSchema,
} from "./mcp-reports-tool.dto";

const ID = "7b0a3c0e-58f4-4a55-9b5e-0c5a0e3a6c11";
const from = "2026-01-01T00:00:00-03:00";
const to = "2026-01-08T00:00:00-03:00";
const daysLater = (days: number) =>
  new Date(Date.parse(from) + days * 24 * 60 * 60 * 1000).toISOString();

describe("the arguments of the report tools", () => {
  const withPeriod = [
    ["reports_response_time", ReportsResponseTimeArgsSchema],
    ["reports_pipeline", ReportsPipelineArgsSchema],
    ["reports_email_campaigns", ReportsEmailCampaignsArgsSchema],
    ["devices_stats", DevicesStatsArgsSchema],
  ] as const;

  describe.each(withPeriod)("%s", (_name, schema) => {
    it("reads the period as two instants", () => {
      expect(schema.parse({ from, to })).toMatchObject({
        from: new Date("2026-01-01T03:00:00Z"),
        to: new Date("2026-01-08T03:00:00Z"),
      });
    });

    it.each([
      [{ to }],
      [{ from }],
      [{ from: "2026-01-01", to }],
      [{ from: "2026-01-01T00:00:00", to }],
      [{ from, to: from }],
      [{ from: to, to: from }],
      [{ from, to, other: 1 }],
    ])("refuses %j", (args) => {
      expect(schema.safeParse(args).success).toBe(false);
    });
  });

  it.each([
    [ReportsResponseTimeArgsSchema, MAX_MESSAGES_REPORT_DAYS],
    [DevicesStatsArgsSchema, MAX_MESSAGES_REPORT_DAYS],
    [ReportsPipelineArgsSchema, MAX_REPORT_DAYS],
    [ReportsEmailCampaignsArgsSchema, MAX_REPORT_DAYS],
  ])("a period has a longest length", (schema, days) => {
    expect(schema.safeParse({ from, to: daysLater(days) }).success).toBe(true);
    const tooLong = schema.safeParse({ from, to: daysLater(days + 1) });
    expect(tooLong.success).toBe(false);
    expect(tooLong.error?.issues[0]).toMatchObject({
      path: ["to"],
      message: `The period is at most ${days} days`,
    });
  });

  it.each([
    [ReportsResponseTimeArgsSchema, "deviceId"],
    [DevicesStatsArgsSchema, "deviceId"],
    [ReportsPipelineArgsSchema, "pipelineId"],
    [ReportsUnansweredArgsSchema, "deviceId"],
  ])("an id is a UUID", (schema, key) => {
    expect(schema.safeParse({ from, to, [key]: ID }).success).toBe(true);
    expect(schema.safeParse({ from, to, [key]: "abc" }).success).toBe(false);
  });

  describe("reports_unanswered", () => {
    it("needs no period and has defaults", () => {
      expect(ReportsUnansweredArgsSchema.parse({})).toEqual({
        includeGroups: false,
        limit: 20,
      });
    });

    it("takes half a period, and refuses one that ends before it starts", () => {
      expect(ReportsUnansweredArgsSchema.parse({ to })).toMatchObject({
        to: new Date(to),
      });
      expect(
        ReportsUnansweredArgsSchema.parse({ from, to: daysLater(5000) }),
      ).toBeTruthy();
      expect(
        ReportsUnansweredArgsSchema.safeParse({ from: to, to: from }).success,
      ).toBe(false);
    });

    it.each([[0], [MAX_UNANSWERED_CHATS + 1], [1.5]])(
      "refuses the limit %j",
      (limit) => {
        expect(ReportsUnansweredArgsSchema.safeParse({ limit }).success).toBe(
          false,
        );
      },
    );
  });

  describe("devices_stats", () => {
    it("counts the days in UTC unless a time zone is given", () => {
      expect(DevicesStatsArgsSchema.parse({ from, to }).timeZone).toBe("UTC");
      expect(
        DevicesStatsArgsSchema.parse({
          from,
          to,
          timeZone: " America/Sao_Paulo ",
        }).timeZone,
      ).toBe("America/Sao_Paulo");
    });

    it.each([["Brasilia"], [""], ["UTC'; DROP TABLE chat; --"]])(
      "refuses the time zone %j",
      (timeZone) => {
        expect(
          DevicesStatsArgsSchema.safeParse({ from, to, timeZone }).success,
        ).toBe(false);
      },
    );
  });
});
