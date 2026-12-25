import {
  devicesStatsOutput,
  reportsEmailCampaignsOutput,
  reportsPipelineOutput,
  reportsResponseTimeOutput,
  reportsUnansweredOutput,
} from "./report-outputs";
import { READS } from "@modules/public-api/application/service/tool-hints";
import { container } from "tsyringe";
import {
  GetDeviceActivityReportUseCase,
  GetResponseTimeReportUseCase,
  GetUnansweredReportUseCase,
} from "@modules/conversations/application/use-case/reports";
import { GetEmailCampaignsReportUseCase } from "@modules/email-marketing/application/use-case/reports";
import { GetPipelineReportUseCase } from "@modules/pipeline/application/use-case/reports";
import {
  DevicesStatsArgsSchema,
  MAX_MESSAGES_REPORT_DAYS,
  MAX_REPORT_DAYS,
  MAX_UNANSWERED_CHATS,
  ReportsEmailCampaignsArgsSchema,
  ReportsPipelineArgsSchema,
  ReportsResponseTimeArgsSchema,
  ReportsUnansweredArgsSchema,
} from "@modules/public-api/application/dto/mcp-reports-tool.dto";
import { assigneeFilterOf, CHAT_ASSIGNEE } from "./assignee-argument";
import { readTool } from "./read-tool.builder";
import { untrusted } from "./tool-answer";
import type { WhatsAppTool } from "./whatsapp-tools.service";

const instant = (what: string) => ({
  type: "string",
  format: "date-time",
  description: `${what} An ISO 8601 instant with its offset, for example 2026-01-31T00:00:00-03:00.`,
});
const FROM = instant("Start of the period (included).");
const TO = instant("End of the period (not included).");
const DEVICE_ID = {
  type: "string",
  description: "Only this device (its id, from devices_list).",
};

/**
 * The numbers of the account over a period: they only read, and each answer
 * is bounded. The period is the caller's to choose, in the user's time zone:
 * the account has none stored.
 */
export const REPORTS_TOOLS: WhatsAppTool[] = [
  readTool({
    name: "reports_response_time",
    hints: READS,
    output: reportsResponseTimeOutput,
    title: "Time to the first answer",
    description: `How long people waited for the first answer, in chats with a person (no groups): the median and the average in seconds, how many waits were answered and how many still have no answer, for the account and per device. A wait starts at the first message a person sends after one of ours and ends at our next message, whoever sent it. Counts the waits that began in the period, at most ${MAX_MESSAGES_REPORT_DAYS} days.`,
    properties: { from: FROM, to: TO, deviceId: DEVICE_ID },
    required: ["from", "to"],
    args: ReportsResponseTimeArgsSchema,
    run: async (query, { access }) =>
      untrusted(
        await container
          .resolve(GetResponseTimeReportUseCase)
          .execute(access.accountId, query),
      ),
  }),

  readTool({
    name: "reports_unanswered",
    hints: READS,
    output: reportsUnansweredOutput,
    title: "Conversations without an answer",
    description: `The chats where a person wrote last and nobody answered: how many (total) and the ones that wait the longest (oldest). It only reads, and reserves nothing: to answer them, use chats_waiting. With from and to, only who waits since a moment of that period.`,
    properties: {
      from: instant("Only who waits since this moment or later."),
      to: instant("Only who waits since before this moment."),
      deviceId: DEVICE_ID,
      assignee: CHAT_ASSIGNEE,
      includeGroups: {
        type: "boolean",
        description:
          "Also the groups where somebody wrote last. Default false.",
      },
      limit: {
        type: "integer",
        minimum: 1,
        maximum: MAX_UNANSWERED_CHATS,
        description: "How many of the oldest to list. Default 20.",
      },
    },
    args: ReportsUnansweredArgsSchema,
    run: async ({ from, to, assignee, ...filter }, { access, agent }) =>
      untrusted(
        await container
          .resolve(GetUnansweredReportUseCase)
          .execute(access.accountId, {
            ...filter,
            since: { from, to },
            assignee: assigneeFilterOf(assignee, agent),
          }),
      ),
  }),

  readTool({
    name: "reports_pipeline",
    hints: READS,
    output: reportsPipelineOutput,
    title: "Pipeline report",
    description: `For each pipeline: the open deals per stage as they are now (count and value), and in the period the deals created, won and lost (count and value, by the date they closed), the win rate, why deals were lost, and the moves between stages taken from the deals' history (how many deals went from one stage to another; forward says it was to a later stage). Values are in cents. A deal reopened after it closed is not counted as won or lost. At most ${MAX_REPORT_DAYS} days.`,
    properties: {
      from: FROM,
      to: TO,
      pipelineId: {
        type: "string",
        description: "Only this pipeline (its id, from pipelines_list).",
      },
    },
    required: ["from", "to"],
    args: ReportsPipelineArgsSchema,
    run: async (query, { access }) =>
      untrusted(
        await container
          .resolve(GetPipelineReportUseCase)
          .execute(access.accountId, query),
      ),
  }),

  readTool({
    name: "reports_email_campaigns",
    hints: READS,
    output: reportsEmailCampaignsOutput,
    title: "E-mail campaign results",
    description: `The results of the e-mail campaigns whose send started in the period: for each one and in total, the audience, sent, delivered, opened, clicked, bounced, complained (spam), failed, suppressed, unsubscribed and skipped, with the rates (delivered of sent; opened and clicked of delivered). The numbers are each campaign's as they are now. At most ${MAX_REPORT_DAYS} days and the 100 newest campaigns.`,
    properties: { from: FROM, to: TO },
    required: ["from", "to"],
    args: ReportsEmailCampaignsArgsSchema,
    run: async (query, { access }) =>
      untrusted(
        await container
          .resolve(GetEmailCampaignsReportUseCase)
          .execute(access.accountId, query),
      ),
  }),

  readTool({
    name: "devices_stats",
    hints: READS,
    output: devicesStatsOutput,
    title: "Chats and messages per day",
    description: `For each device, per day: how many chats had a message, and how many messages came in and went out (no reactions, no system notices, no failed sends). A day with no message is absent. The days are cut in timeZone. At most ${MAX_MESSAGES_REPORT_DAYS} days.`,
    properties: {
      from: FROM,
      to: TO,
      timeZone: {
        type: "string",
        description:
          "The user's IANA time zone, for example America/Sao_Paulo. Default UTC.",
      },
      deviceId: DEVICE_ID,
    },
    required: ["from", "to"],
    args: DevicesStatsArgsSchema,
    run: async (query, { access }) =>
      untrusted(
        await container
          .resolve(GetDeviceActivityReportUseCase)
          .execute(access.accountId, query),
      ),
  }),
];
