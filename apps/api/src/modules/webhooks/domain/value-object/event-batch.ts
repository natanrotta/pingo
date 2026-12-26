import type { AccountEventRecord } from "@modules/activity/domain/value-object/event-message";

/** A mass operation is over when nothing more of it comes for this long. */
export const BATCH_QUIET_MS = 15_000;

/** A mass operation is told once; the rows of a chat's start are one event. */
export const batchOf = ({
  type,
  subject,
}: AccountEventRecord): string | null =>
  type === "chat.started" ? null : subject.batchId;
