/**
 * Whether MillionSend still takes the connection's key. Declared once in
 * `@pingo/shared-types` and mirrored by the Prisma `email_connection_status`
 * enum: `email-connection-status.spec.ts` pins the two.
 */
export type { EmailConnectionStatus } from "@pingo/shared-types";
