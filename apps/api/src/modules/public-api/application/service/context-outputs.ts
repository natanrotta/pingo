import { assignee, dealNote, tag } from "./crm-outputs";
import { scheduledMessage } from "./channel-outputs";
import {
  anything,
  flag,
  list,
  nullable,
  number,
  record,
  text,
} from "./output-schema";

const answer = record({ label: text, value: anything });

export const contextGetOutput = record({
  contact: nullable(
    record({
      id: text,
      name: text,
      email: nullable(text),
      phone: nullable(text),
      instagramUsername: nullable(text),
      tags: list(tag),
      customFields: list(answer),
    }),
  ),
  deals: list(
    record({
      id: text,
      pipelineId: text,
      pipelineName: text,
      stageId: text,
      stageName: text,
      status: text,
      valueCents: nullable(number),
      assignee,
      daysInStage: number,
      createdAt: text,
    }),
  ),
  dealCustomFields: list(answer),
  notes: list(dealNote),
  chats: list(
    record({
      id: text,
      deviceId: text,
      type: text,
      jid: nullable(text),
      name: nullable(text),
      isGroup: flag,
      assignee,
      waitingSince: nullable(text),
      windowClosesAt: nullable(text),
      windowOpen: flag,
      transcript: list(text),
      scheduled: list(scheduledMessage),
    }),
  ),
  history: list(anything),
  emails: list(
    record({
      campaignId: text,
      campaignName: text,
      subject: nullable(text),
      status: text,
      sentAt: nullable(text),
      events: list(
        record({ type: text, count: number, firstAt: text, lastAt: text }),
      ),
      links: list(text),
    }),
  ),
  yourRequests: list(
    record({
      id: text,
      kind: text,
      title: text,
      status: text,
      dealId: nullable(text),
      chatId: nullable(text),
      createdAt: text,
    }),
  ),
});
