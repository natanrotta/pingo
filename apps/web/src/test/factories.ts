import {
  DEFAULT_AGENT_HEARS,
  DEFAULT_AGENT_POLICY,
  type CustomFieldDTO,
  type CustomFieldTemplateDTO,
} from "@pingo/shared-types";
import type {
  AgentDTO,
  AgentWorkDTO,
  AiActionDetailDTO,
  AiActionDTO,
  AiNoticeSettingsDTO,
  ContactDTO,
  TagWithCountDTO,
  ChatMessageDTO,
  ChatPreviewDTO,
  DeviceWebhooks,
  InstagramDeviceDTO,
  InstagramInteractionDTO,
  AccountTemplateDTO,
  EmailCampaignMetricsDTO,
  MessageTemplateDTO,
  HistorySyncDTO,
  OfficialDeviceDTO,
  WhatsAppDeviceDTO,
  ContactImportDTO,
} from "@pingo/shared-types";

/** What the API answers, for the specs. */

const DATE = "2026-01-01T00:00:00.000Z";

const NO_WEBHOOKS: DeviceWebhooks = {
  onConnect: null,
  onDisconnect: null,
  onReceive: null,
  onMessageStatus: null,
  onSend: null,
  onWaiting: null,
  onComment: null,
  onMention: null,
};

/** A device whose own profile was never read. */
const NO_DEVICE_PROFILE = {
  name: null,
  about: null,
  refreshing: false,
  checkedAt: null,
};

export const makeWhatsAppDevice = (
  overrides: Partial<WhatsAppDeviceDTO> = {},
): WhatsAppDeviceDTO => ({
  type: "WHATSAPP",
  id: "d1",
  name: "Vendas",
  identifier: null,
  status: "CONNECTED",
  statusReason: null,
  statusCode: null,
  statusChangedAt: null,
  resumeAt: null,
  phoneLastSeenAt: null,
  outreachPausedUntil: null,
  hasReceiveSecret: false,
  hasWaitingSecret: false,
  waiting: { maxChats: 10, maxWaitMinutes: 15, messagesPerChat: 15 },
  webhooks: NO_WEBHOOKS,
  lastConnectedAt: null,
  syncHistory: false,
  avatarUrl: null,
  profile: NO_DEVICE_PROFILE,
  createdAt: DATE,
  updatedAt: DATE,
  ...overrides,
});

export const makeOfficialDevice = (
  overrides: Partial<OfficialDeviceDTO> = {},
): OfficialDeviceDTO => ({
  type: "WHATSAPP_OFFICIAL",
  id: "o1",
  name: "Oficial",
  identifier: "5511999990000",
  status: "ACTIVE",
  statusReason: null,
  statusChangedAt: DATE,
  wabaId: "1001",
  phoneNumberId: "2002",
  displayPhoneNumber: "+55 11 99999-0000",
  verifiedName: "Loja da Ana",
  qualityRating: "GREEN",
  tokenExpiresAt: null,
  firstWebhookAt: DATE,
  hasReceiveSecret: false,
  hasWaitingSecret: false,
  waiting: { maxChats: 10, maxWaitMinutes: 15, messagesPerChat: 15 },
  webhooks: NO_WEBHOOKS,
  avatarUrl: null,
  profile: NO_DEVICE_PROFILE,
  createdAt: DATE,
  updatedAt: DATE,
  ...overrides,
});

export const makeChat = (
  overrides: Partial<ChatPreviewDTO> = {},
): ChatPreviewDTO => ({
  id: "c1",
  type: "WHATSAPP",
  deviceId: "d1",
  jid: "ana@lid",
  phone: "5511999990000",
  name: "Ana",
  username: null,
  // No contact: a header that has one reads it.
  contactId: null,
  isGroup: false,
  lastMessageAt: null,
  lastInboundAt: null,
  unreadCount: 0,
  windowClosesAt: null,
  avatarUrl: null,
  avatarRef: null,
  lastMessage: null,
  waitingSince: null,
  hasPostMessages: false,
  assignee: null,
  ...overrides,
});

export const makeMessage = (
  overrides: Partial<ChatMessageDTO> = {},
): ChatMessageDTO => ({
  id: "m1",
  chatId: "c1",
  chatJid: "ana@lid",
  waMessageId: "WA",
  senderName: "Ana",
  fromMe: false,
  status: null,
  type: "text",
  content: { text: "oi" },
  source: null,
  sentAt: "2026-01-01T12:00:00Z",
  deliveredAt: null,
  readAt: null,
  playedAt: null,
  failedAt: null,
  error: null,
  editedAt: null,
  deletedAt: null,
  deletedScope: null,
  reactions: [],
  media: null,
  sentByAgent: null,
  ...overrides,
});

export const makeInstagramDevice = (
  overrides: Partial<InstagramDeviceDTO> = {},
): InstagramDeviceDTO => ({
  type: "INSTAGRAM",
  id: "i1",
  name: "Loja no Instagram",
  identifier: "@loja.da.ana",
  instagramId: "17841400000000001",
  username: "loja.da.ana",
  status: "ACTIVE",
  statusReason: null,
  statusChangedAt: DATE,
  tokenExpiresAt: null,
  firstWebhookAt: DATE,
  hasReceiveSecret: false,
  hasWaitingSecret: false,
  waiting: { maxChats: 10, maxWaitMinutes: 15, messagesPerChat: 15 },
  webhooks: NO_WEBHOOKS,
  avatarUrl: null,
  profile: NO_DEVICE_PROFILE,
  createdAt: DATE,
  updatedAt: DATE,
  ...overrides,
});

export const makeInteraction = (
  overrides: Partial<InstagramInteractionDTO> = {},
): InstagramInteractionDTO => ({
  id: "ix1",
  deviceId: "i1",
  kind: "COMMENT",
  commentId: "c-100",
  mediaId: "m-100",
  parentId: null,
  username: "ana",
  text: "Quanto custa?",
  permalink: "https://www.instagram.com/p/abc/",
  occurredAt: "2026-01-01T12:00:00Z",
  canReplyInPublic: true,
  canReplyInPrivate: true,
  replies: [],
  messageId: "msg-c1",
  chatId: "chat-1",
  ...overrides,
});

export const makeTemplate = (
  overrides: Partial<MessageTemplateDTO> = {},
): MessageTemplateDTO => ({
  id: "t1",
  name: "pedido_enviado",
  language: "pt_BR",
  category: "UTILITY",
  status: "APPROVED",
  quality: null,
  rejectedReason: null,
  canSend: true,
  header: null,
  headerMedia: null,
  body: "Oi {{1}}, seu pedido saiu.",
  footer: null,
  buttons: [],
  variables: [{ key: "body.1", component: "body", label: "1", example: "Ana" }],
  updatedAt: DATE,
  ...overrides,
});

export const makeAccountTemplate = (
  overrides: Partial<AccountTemplateDTO> = {},
): AccountTemplateDTO => ({
  ...makeTemplate(),
  metaTemplateId: "9001",
  wabaId: "100",
  deviceIds: ["o1"],
  recentSends: 0,
  ...overrides,
});

export const makeHistorySync = (
  overrides: Partial<HistorySyncDTO> = {},
): HistorySyncDTO => ({
  id: "s1",
  deviceId: "d1",
  deviceName: "Vendas",
  trigger: "MANUAL",
  status: "RUNNING",
  total: 10,
  done: 4,
  errorCode: null,
  createdAt: DATE,
  startedAt: DATE,
  finishedAt: null,
  ...overrides,
});

/** A key of the tag palette, not a color of the interface. */
const TAG_COLOR: TagWithCountDTO["color"] = "pink";

export const makeTag = (
  overrides: Partial<TagWithCountDTO> = {},
): TagWithCountDTO => ({
  id: "t1",
  label: "VIP",
  color: TAG_COLOR,
  contactCount: 10,
  ...overrides,
});

export const makeContact = (
  overrides: Partial<ContactDTO> = {},
): ContactDTO => ({
  id: "c1",
  name: "Ana Souza",
  email: "ana@exemplo.com",
  phone: {
    e164: "+5548991023381",
    country: "BR",
    nationalNumber: "48991023381",
  },
  instagramUsername: null,
  avatarRef: "avatar-01",
  tags: [],
  source: "MANUAL",
  createdAt: DATE,
  updatedAt: DATE,
  ...overrides,
});

/** Its fields may leave out what does not matter to the test. */
export const makeCustomTemplate = ({
  fields = [{}],
  ...overrides
}: Partial<Omit<CustomFieldTemplateDTO, "fields">> & {
  fields?: Partial<CustomFieldDTO>[];
} = {}): CustomFieldTemplateDTO => ({
  id: "t1",
  name: "Dados pessoais",
  description: null,
  appliesToContacts: false,
  appliesToDeals: false,
  isArchived: false,
  updatedAt: "2026-12-24T12:00:00.000Z",
  fields: fields.map((field, index) => ({
    id: `f${index + 1}`,
    label: `Campo ${index + 1}`,
    type: "TEXT",
    options: [],
    isRequired: false,
    defaultValue: null,
    ...field,
  })),
  ...overrides,
});

/** A campaign's metrics: nothing sent yet, unless said. */
export const makeEmailMetrics = (
  overrides: Partial<EmailCampaignMetricsDTO> = {},
): EmailCampaignMetricsDTO => ({
  audience: 0,
  sent: 0,
  delivered: 0,
  opened: 0,
  clicked: 0,
  bounced: 0,
  complained: 0,
  failed: 0,
  suppressed: 0,
  unsubscribed: 0,
  skipped: 0,
  rates: {
    delivered: null,
    opened: null,
    clicked: null,
    clickedOfOpened: null,
  },
  lastActivityAt: null,
  ...overrides,
});

export const makeContactImport = (
  overrides: Partial<ContactImportDTO> = {},
): ContactImportDTO => ({
  id: "imp1",
  status: "PROCESSING",
  fileName: "contatos.csv",
  totalRows: 10,
  processedRows: 4,
  counters: { created: 2, updated: 1, skipped: 1, failed: 0 },
  mapping: { Nome: "name", Email: "email" },
  errorCode: null,
  startedAt: DATE,
  completedAt: null,
  createdAt: DATE,
  ...overrides,
});

export const makeAgent = (overrides: Partial<AgentDTO> = {}): AgentDTO => ({
  id: "a1",
  key: "sdr-bot",
  name: "SDR Bot",
  color: 0,
  active: true,
  source: "dashboard",
  policy: DEFAULT_AGENT_POLICY,
  responseWebhookUrl: null,
  hears: DEFAULT_AGENT_HEARS,
  reach: { unassigned: false, pipelineIds: [], deviceIds: [] },
  queuePaused: null,
  confirmsDone: false,
  createdAt: DATE,
  stats: { actions: 0, pending: 0, attending: 0 },
  ...overrides,
});

/** An item of an agent's queue: a deal that waits. */
export const makeAgentWork = (
  overrides: Partial<AgentWorkDTO> = {},
): AgentWorkDTO => ({
  id: "w1",
  subject: { type: "deal", id: "d1", label: "Odonto Prime" },
  status: "gathering",
  events: [{ id: "e1", type: "deal.stage_moved", occurredAt: DATE }],
  eventTypes: ["deal.stage_moved"],
  eventCount: 1,
  attempts: 0,
  error: null,
  summary: null,
  actions: [],
  createdAt: DATE,
  dueAt: DATE,
  deliveredAt: null,
  finishedAt: null,
  canResend: false,
  ...overrides,
});

export const makeAiAction = (
  overrides: Partial<AiActionDTO> = {},
): AiActionDTO => ({
  id: "ac1",
  agent: { id: "a1", key: "sdr-bot", name: "SDR Bot", color: 0 },
  kind: "lose_deal",
  mode: "approval",
  status: "pending",
  title: "Marcar Odonto Prime como perdido",
  summary: "Motivo: Preço",
  reason: null,
  target: { type: "deal", label: "Odonto Prime · Inbound" },
  chatId: null,
  dealId: "d1",
  contactId: null,
  campaignId: null,
  pipelineId: "p1",
  error: null,
  decidedVia: null,
  decidedBy: null,
  decidedAt: null,
  decisionReason: null,
  expiresAt: null,
  workId: null,
  code: "8F3K",
  createdAt: DATE,
  ...overrides,
});

export const makeAiActionDetail = (
  overrides: Partial<AiActionDetailDTO> = {},
): AiActionDetailDTO => ({
  ...makeAiAction(),
  body: null,
  events: [
    { id: "ev1", type: "requested", detail: null, by: null, createdAt: DATE },
  ],
  approvalEffect: null,
  ...overrides,
});

export const makeAiNoticeSettings = (
  overrides: Partial<AiNoticeSettingsDTO> = {},
): AiNoticeSettingsDTO => ({
  notifier: {
    status: "CONNECTED",
    number: "5554996612088",
    connectedAt: DATE,
  },
  phone: "5554999990000",
  phoneVerifiedAt: DATE,
  pendingPhone: null,
  codeExpiresAt: null,
  approvalsOn: true,
  handoffsOn: false,
  body: "*{agente}* precisa da sua aprovação\n\n{contexto}\n\n*{sim}* para aprovar\n*{nao}* para recusar",
  defaultBody:
    "*{agente}* precisa da sua aprovação\n\n{contexto}\n\n*{sim}* para aprovar\n*{nao}* para recusar",
  bodyIsDefault: true,
  yesWord: "SIM",
  noWord: "NÃO",
  defaultYesWord: "SIM",
  defaultNoWord: "NÃO",
  ...overrides,
});
