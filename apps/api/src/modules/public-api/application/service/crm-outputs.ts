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

/* What the tools of contacts and deals answer. Each is checked against what its
 * tool returns: a field that changes there does not compile here. */

export const contactPhone = record({
  e164: text,
  country: text,
  nationalNumber: text,
});
export const tag = record({ id: text, label: text, color: text });
export const contact = record({
  id: text,
  name: text,
  email: nullable(text),
  phone: nullable(contactPhone),
  instagramUsername: nullable(text),
  avatarRef: text,
  tags: list(tag),
  source: text,
  createdAt: text,
  updatedAt: text,
});
const contactPage = record({
  contacts: list(contact),
  nextCursor: nullable(text),
  total: optional(number),
});
export const assignee = anything;
const contactChat = record({
  id: text,
  deviceId: text,
  type: text,
  lastMessageAt: nullable(text),
  assignee,
});
export const contactDeal = record({
  id: text,
  groupName: text,
  pipelineId: text,
  pipelineName: text,
  stageId: text,
  stageName: text,
  stageColor: text,
  status: text,
  valueCents: nullable(number),
  stageEnteredAt: text,
  assignee,
  createdAt: text,
});
const customField = record({
  fieldId: text,
  template: text,
  label: text,
  type: text,
  options: optional(list(text)),
  isRequired: flag,
  value: anything,
});
const tagWithCount = record({
  contactCount: number,
  id: text,
  label: text,
  color: text,
});
const pipelineStageWithCount = record({
  dealCount: number,
  id: text,
  pipelineId: text,
  name: text,
  color: text,
  kind: text,
  position: number,
});
const dealContact = record({
  id: text,
  name: text,
  email: nullable(text),
  phone: nullable(text),
  avatarRef: text,
});
const dealCard = record({
  id: text,
  pipelineId: text,
  stageId: text,
  status: text,
  stageEnteredAt: text,
  lostReason: nullable(text),
  closedAt: nullable(text),
  valueCents: nullable(number),
  contact: dealContact,
  contactTags: list(tag),
  dealTags: list(tag),
  assignee,
  createdAt: text,
});
const dealPage = record({ deals: list(dealCard), nextCursor: nullable(text) });
const accountHistory = record({
  events: list(anything),
  notes: optional(anything),
});
export const dealNote = record({
  id: text,
  dealId: text,
  text,
  author: assignee,
  createdAt: text,
});
const lostReason = record({ id: text, label: text });
const lostReasonPage = record({
  reasons: list(lostReason),
  nextCursor: nullable(text),
});

export const contactsListOutput = contactPage;
export const contactsGetOutput = record({
  contact,
  customFields: list(customField),
  chats: list(contactChat),
  deals: list(contactDeal),
});
export const tagsListOutput = list(tagWithCount);
export const bulkOperationsGetOutput = record({
  id: text,
  kind: text,
  action: text,
  status: text,
  total: number,
  processed: number,
  failed: number,
  attempts: number,
  createdAt: text,
  finishedAt: nullable(text),
  retryAt: nullable(text),
  fromAgent: flag,
  failures: list(record({ id: text, code: text, count: number })),
  /** Only of an import of contacts that is over. */
  report: optional(anything),
});
export const customFieldTemplatesListOutput = list(
  record({ id: text, name: text, fields: list(text) }),
);
export const pipelinesListOutput = list(
  record({
    pipelines: list(
      record({
        stages: list(pipelineStageWithCount),
        dealCount: number,
        stageCount: number,
        id: text,
        groupId: text,
        name: text,
        position: number,
      }),
    ),
    id: text,
    name: text,
    color: text,
    emoji: text,
    isDefault: flag,
    position: number,
  }),
);
export const dealsListOutput = dealPage;
export const dealsGetOutput = record({
  deal: dealCard,
  customFields: list(customField),
  chats: list(contactChat),
  notes: list(dealNote),
  recentEvents: list(anything),
});
export const dealsHistoryOutput = accountHistory;
export const dealsLostReasonsOutput = lostReasonPage;
