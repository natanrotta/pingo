import { z } from "zod";
import { assigneeField } from "./mcp-tool.dto";

// The arguments of the MCP tools that report. A period is two ISO 8601
// instants with their offset: `from` counts, `to` does not.

const DAY_MS = 24 * 60 * 60 * 1000;

/** The longest period of a report that reads the messages. */
export const MAX_MESSAGES_REPORT_DAYS = 92;
/** The longest period of the other reports. */
export const MAX_REPORT_DAYS = 366;
export const MAX_UNANSWERED_CHATS = 50;

const id = z.string().uuid();

const instant = z
  .string()
  .datetime({ offset: true })
  .transform((value) => new Date(value));

interface Period {
  from?: Date | undefined;
  to?: Date | undefined;
}

/** `to` after `from`, and no more than `maxDays` apart. */
const period =
  (maxDays: number) =>
  ({ from, to }: Period, context: z.RefinementCtx): void => {
    if (!from || !to) return;
    const span = to.getTime() - from.getTime();
    if (span <= 0) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["to"],
        message: "to must be after from",
      });
    } else if (span > maxDays * DAY_MS) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["to"],
        message: `The period is at most ${maxDays} days`,
      });
    }
  };

const isTimeZone = (value: string): boolean => {
  try {
    new Intl.DateTimeFormat("en", { timeZone: value });
    return true;
  } catch {
    return false;
  }
};

/** An IANA name, as Postgres and `Intl` know it. */
const timeZone = z
  .string()
  .trim()
  .min(1)
  .max(64)
  .refine(isTimeZone, "Not an IANA time zone (for example America/Sao_Paulo)");

export const ReportsResponseTimeArgsSchema = z
  .object({ from: instant, to: instant, deviceId: id.optional() })
  .strict()
  .superRefine(period(MAX_MESSAGES_REPORT_DAYS));

/** The period is optional here: without it, everyone who waits now. */
export const ReportsUnansweredArgsSchema = z
  .object({
    from: instant.optional(),
    to: instant.optional(),
    deviceId: id.optional(),
    assignee: assigneeField.optional(),
    includeGroups: z.boolean().default(false),
    limit: z.number().int().min(1).max(MAX_UNANSWERED_CHATS).default(20),
  })
  .strict()
  .superRefine(period(Number.POSITIVE_INFINITY));

export const ReportsPipelineArgsSchema = z
  .object({ from: instant, to: instant, pipelineId: id.optional() })
  .strict()
  .superRefine(period(MAX_REPORT_DAYS));

export const ReportsEmailCampaignsArgsSchema = z
  .object({ from: instant, to: instant })
  .strict()
  .superRefine(period(MAX_REPORT_DAYS));

export const DevicesStatsArgsSchema = z
  .object({
    from: instant,
    to: instant,
    timeZone: timeZone.default("UTC"),
    deviceId: id.optional(),
  })
  .strict()
  .superRefine(period(MAX_MESSAGES_REPORT_DAYS));
