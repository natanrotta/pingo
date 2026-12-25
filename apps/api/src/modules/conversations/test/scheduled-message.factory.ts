import {
  ScheduledMessage,
  type ScheduledMessageProps,
} from "@modules/conversations/domain/entity/scheduled-message.entity";

let sequence = 0;

export const makeScheduledMessageProps = (
  overrides: Partial<ScheduledMessageProps> = {},
): ScheduledMessageProps => {
  sequence += 1;
  return {
    id: `scheduled-${String(sequence).padStart(4, "0")}`,
    accountId: "account-1",
    chatId: "chat-ana@lid",
    deviceId: "device-1",
    author: { type: "user", id: "user-1", name: "Bia" },
    cancelOnReply: false,
    body: "Bom dia!",
    scheduledAt: new Date("2025-01-02T12:00:00.000Z"),
    status: "SCHEDULED",
    messageId: null,
    error: null,
    claimedAt: null,
    createdAt: new Date("2025-01-01"),
    updatedAt: new Date("2025-01-01"),
    ...overrides,
  };
};

export const makeScheduledMessage = (
  overrides: Partial<ScheduledMessageProps> = {},
): ScheduledMessage =>
  new ScheduledMessage(makeScheduledMessageProps(overrides));
