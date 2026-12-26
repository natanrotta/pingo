import { assignee, contact, contactDeal } from "./crm-outputs";
import {
  anything,
  flag,
  list,
  nullable,
  number,
  optional,
  record,
  text,
} from "./output-schema";

/* What the tools of the devices, the chats and the messages answer. Each is checked against what its
 * tool returns: a field that changes there does not compile here. */

export const device = record({
  lastConnectedAt: optional(nullable(text)),
  deviceId: text,
  type: text,
  name: text,
  phone: nullable(text),
  status: text,
  statusReason: nullable(text),
  statusChangedAt: nullable(text),
});
const deviceGroup = record({ jid: text, name: text });
const templateSync = record({
  status: text,
  savedTemplates: number,
  errorReason: nullable(text),
  startedAt: text,
  finishedAt: nullable(text),
});
const templateVariable = record({
  key: text,
  component: text,
  label: text,
  example: nullable(text),
});
const channelCapabilities = record({
  send: list(text),
  quote: flag,
  react: flag,
  deleteForEveryone: flag,
  markRead: flag,
  serviceWindowHours: nullable(number),
  templates: flag,
  groups: flag,
  comments: flag,
  firstContactLimit: flag,
  chatKey: text,
});
const lastMessage = record({
  errorReason: nullable(text),
  type: text,
  status: nullable(text),
  id: text,
  senderName: nullable(text),
  fromMe: flag,
  content: anything,
  sentAt: text,
  deletedScope: nullable(text),
});
const chatLine = record({
  windowOpen: optional(flag),
  id: text,
  deviceId: text,
  type: text,
  jid: nullable(text),
  name: nullable(text),
  phone: nullable(text),
  username: nullable(text),
  contactId: nullable(text),
  isGroup: flag,
  unreadCount: number,
  waitingSince: nullable(text),
  lastMessageAt: nullable(text),
  lastInboundAt: nullable(text),
  windowClosesAt: nullable(text),
  assignee,
  lastMessage: nullable(lastMessage),
});
const agentRef = record({ id: text, name: text, color: number });
const messageError = record({
  reason: text,
  code: nullable(number),
  details: nullable(text),
  action: nullable(text),
});
const messageMedia = record({ id: text, status: text });
const messageReaction = record({
  emoji: text,
  fromMe: flag,
  senderName: nullable(text),
  reactedAt: text,
});
const chatMessage = record({
  id: text,
  chatId: text,
  chatJid: nullable(text),
  waMessageId: nullable(text),
  senderName: nullable(text),
  fromMe: flag,
  status: nullable(text),
  type: text,
  content: anything,
  source: nullable(text),
  sentAt: text,
  deliveredAt: nullable(text),
  readAt: nullable(text),
  playedAt: nullable(text),
  failedAt: nullable(text),
  error: nullable(messageError),
  editedAt: nullable(text),
  deletedAt: nullable(text),
  deletedScope: nullable(text),
  reactions: list(messageReaction),
  media: nullable(messageMedia),
  sentByAgent: nullable(agentRef),
});
const chatMessagesPage = record({
  messages: list(chatMessage),
  nextBefore: nullable(text),
  nextAfter: nullable(text),
  windowClosesAt: nullable(text),
  serverTime: text,
});
const deviceUpdates = record({
  events: list(anything),
  cursor: number,
  hasMore: flag,
  gap: flag,
});
const waitingMessage = record({
  isNew: flag,
  replyTo: optional(text),
  failed: optional(flag),
  type: text,
  id: text,
  senderName: nullable(text),
  fromMe: flag,
  content: anything,
  sentAt: text,
});
const waitingChat = record({
  waitingSince: text,
  newMessages: number,
  messages: list(waitingMessage),
  id: text,
  name: nullable(text),
  jid: nullable(text),
  phone: nullable(text),
  username: nullable(text),
  isGroup: flag,
  windowClosesAt: nullable(text),
});
const waitingChats = record({
  enabled: flag,
  chats: list(waitingChat),
  hasMore: flag,
});
const instagramReply = record({
  id: text,
  kind: text,
  text,
  source: text,
  status: text,
  errorReason: nullable(text),
  createdAt: text,
});
const instagramInteraction = record({
  id: text,
  deviceId: text,
  kind: text,
  commentId: nullable(text),
  mediaId: nullable(text),
  parentId: nullable(text),
  username: nullable(text),
  text: nullable(text),
  permalink: nullable(text),
  occurredAt: text,
  canReplyInPublic: flag,
  canReplyInPrivate: flag,
  replies: list(instagramReply),
  messageId: nullable(text),
  chatId: nullable(text),
});
const instagramInteractionsPage = record({
  interactions: list(instagramInteraction),
  nextBefore: nullable(text),
});

export const devicesListOutput = list(device);
export const devicesListGroupsOutput = list(deviceGroup);
export const templatesListOutput = record({
  templates: list(
    record({
      header: nullable(text),
      headerMedia: nullable(text),
      body: text,
      footer: nullable(text),
      buttons: list(text),
      variables: list(templateVariable),
      deviceIds: list(text),
      id: text,
      name: text,
      language: text,
      category: text,
      status: text,
      canSend: flag,
    }),
  ),
  truncated: flag,
  sync: nullable(templateSync),
});
export const devicesCapabilitiesOutput = list(
  record({
    firstContactsPausedUntil: optional(nullable(text)),
    deviceId: text,
    type: text,
    name: text,
    status: text,
    capabilities: channelCapabilities,
  }),
);
export const chatsListOutput = record({
  chats: list(chatLine),
  nextCursor: nullable(text),
});
export const chatsGetOutput = record({
  chat: chatLine,
  contact: nullable(contact),
  deals: list(contactDeal),
});
export const chatsTranscriptOutput = record({
  messages: number,
  hasOlder: flag,
  windowClosesAt: nullable(text),
  transcript: text,
});
export const messagesListOutput = chatMessagesPage;
export const messagesSearchOutput = list(chatMessage);
export const updatesGetOutput = deviceUpdates;
export const chatsWaitingOutput = waitingChats;
export const mediaDownloadOutput = record({
  mimeType: text,
  fileName: nullable(text),
  sizeBytes: optional(number),
  inline: optional(flag),
  text: optional(text),
});
export const instagramInteractionsOutput = instagramInteractionsPage;

export const scheduledMessage = record({
  id: text,
  chatId: text,
  deviceId: text,
  text,
  author: record({ type: text, id: text, name: text }),
  scheduledAt: text,
  cancelOnReply: flag,
  status: text,
  error: nullable(record({ code: text, message: text })),
  createdAt: text,
});
export const scheduledMessagesOutput = record({
  items: list(scheduledMessage),
  hasMore: flag,
});
