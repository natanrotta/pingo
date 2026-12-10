/**
 * The statuses of a scheduled message. Declared once in `@pingo/shared-types`
 * and mirrored by the Prisma enum `scheduled_message_status`:
 * `scheduled-message-status.spec.ts` pins them.
 */
export type { ScheduledMessageStatus } from "@pingo/shared-types";

/** How long the job that is sending a scheduled message keeps it to itself.
 *  Past it, the send is taken as lost and anybody may take the message. */
export const SCHEDULED_MESSAGE_LEASE_MS = 120_000;
