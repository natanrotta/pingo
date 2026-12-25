import { assignee } from "./crm-outputs";
import {
  flag,
  list,
  nullable,
  number,
  optional,
  record,
  text,
} from "./output-schema";

/* What the reports and the e-mail tools answer. Each is checked against what its
 * tool returns: a field that changes there does not compile here. */

const emailCampaignCounts = record({
  FAILED: number,
  SENDING: number,
  QUEUED: number,
  SENT: number,
  DELIVERED: number,
  BOUNCED: number,
  COMPLAINED: number,
  SUPPRESSED: number,
  SKIPPED: number,
  total: number,
});
const rates = record({
  delivered: nullable(number),
  opened: nullable(number),
  clicked: nullable(number),
  clickedOfOpened: nullable(number),
});
const emailCampaignMetrics = record({
  audience: number,
  sent: number,
  delivered: number,
  opened: number,
  clicked: number,
  bounced: number,
  complained: number,
  failed: number,
  suppressed: number,
  unsubscribed: number,
  skipped: number,
  rates,
  lastActivityAt: nullable(text),
});
const emailCampaignDetail = record({
  estimatedDays: nullable(number),
  sharingWith: number,
  id: text,
  name: text,
  templateId: text,
  templateName: text,
  templateDeleted: flag,
  subject: nullable(text),
  status: text,
  pausedReason: nullable(text),
  scheduledAt: nullable(text),
  startedAt: nullable(text),
  completedAt: nullable(text),
  createdAt: text,
  updatedAt: text,
  counts: emailCampaignCounts,
  metrics: emailCampaignMetrics,
});
const emailQuota = record({
  connected: flag,
  sentToday: number,
  dailyLimit: number,
  remaining: number,
  resetsAt: text,
  sendingCampaigns: number,
});
const emailRecipient = record({
  id: text,
  contactId: text,
  name: nullable(text),
  email: text,
  status: text,
  error: nullable(text),
  sentAt: nullable(text),
  deliveredAt: nullable(text),
  openedAt: nullable(text),
  clickedAt: nullable(text),
  /** Of the event asked for. */
  event: nullable(
    record({ type: text, count: number, firstAt: text, lastAt: text }),
  ),
});
const responseTimeStats = record({
  answered: number,
  waiting: number,
  averageSeconds: nullable(number),
  medianSeconds: nullable(number),
});
const responseTimeReport = record({
  from: text,
  to: text,
  total: responseTimeStats,
  devices: list(
    record({
      deviceId: text,
      name: text,
      type: text,
      answered: number,
      waiting: number,
      averageSeconds: nullable(number),
      medianSeconds: nullable(number),
    }),
  ),
});
const unansweredChat = record({
  chatId: text,
  deviceId: text,
  type: text,
  jid: nullable(text),
  name: nullable(text),
  phone: nullable(text),
  contactId: nullable(text),
  isGroup: flag,
  waitingSince: nullable(text),
  lastMessageAt: nullable(text),
  unreadCount: number,
  windowClosesAt: nullable(text),
  assignee,
});
const unansweredReport = record({
  total: number,
  oldest: list(unansweredChat),
  hasMore: flag,
});
const dealTotals = record({ deals: number, valueCents: number });
const pipelineReportMove = record({
  fromStageId: text,
  fromStageName: text,
  toStageId: text,
  toStageName: text,
  deals: number,
  forward: flag,
});
const pipelineReportStage = record({
  stageId: text,
  name: text,
  kind: text,
  deals: number,
  valueCents: number,
});
const pipelineReportEntry = record({
  pipelineId: text,
  name: text,
  stages: list(pipelineReportStage),
  open: dealTotals,
  created: number,
  won: dealTotals,
  lost: dealTotals,
  winRate: nullable(number),
  lostReasons: list(
    record({ reason: nullable(text), deals: number, valueCents: number }),
  ),
  moves: list(pipelineReportMove),
});
const pipelineReport = record({
  from: text,
  to: text,
  won: dealTotals,
  lost: dealTotals,
  pipelines: list(pipelineReportEntry),
  hasMore: flag,
});
const campaignTotals = record({
  failed: number,
  delivered: number,
  opened: number,
  clicked: number,
  audience: number,
  sent: number,
  bounced: number,
  complained: number,
  suppressed: number,
  unsubscribed: number,
  skipped: number,
  rates,
});
const emailCampaignResults = record({
  id: text,
  name: text,
  subject: nullable(text),
  status: text,
  startedAt: nullable(text),
  completedAt: nullable(text),
  failed: number,
  delivered: number,
  opened: number,
  clicked: number,
  audience: number,
  sent: number,
  bounced: number,
  complained: number,
  suppressed: number,
  unsubscribed: number,
  skipped: number,
  rates,
});
const emailCampaignsReport = record({
  from: text,
  to: text,
  campaigns: number,
  hasMore: flag,
  totals: campaignTotals,
  results: list(emailCampaignResults),
});
const deviceActivityDay = record({
  day: text,
  chats: number,
  inbound: number,
  outbound: number,
});
const deviceActivityReport = record({
  from: text,
  to: text,
  timeZone: text,
  devices: list(
    record({
      deviceId: text,
      name: text,
      type: text,
      inbound: number,
      outbound: number,
      days: list(deviceActivityDay),
    }),
  ),
});

export const emailCampaignsListOutput = list(
  record({
    id: text,
    name: text,
    templateId: text,
    templateName: text,
    subject: nullable(text),
    status: text,
    pausedReason: nullable(text),
    scheduledAt: nullable(text),
    startedAt: nullable(text),
    completedAt: nullable(text),
    recipients: number,
    sent: number,
    delivered: number,
    opened: number,
    clicked: number,
    bounced: number,
    unsubscribed: number,
  }),
);
export const emailCampaignsGetOutput = record({
  recipients: optional(list(emailRecipient)),
  nextCursor: optional(nullable(text)),
  campaign: emailCampaignDetail,
  quota: emailQuota,
});
export const emailTemplatesListOutput = list(
  record({
    id: text,
    name: text,
    subject: text,
    /** The contact's data it uses: `contato.nome`. */
    variables: list(text),
    campaignCount: number,
    updatedAt: text,
  }),
);
export const reportsResponseTimeOutput = responseTimeReport;
export const reportsUnansweredOutput = unansweredReport;
export const reportsPipelineOutput = pipelineReport;
export const reportsEmailCampaignsOutput = emailCampaignsReport;
export const devicesStatsOutput = deviceActivityReport;
