import { z } from "zod";
import { ACCOUNT_EVENT_TYPES } from "@pingo/shared-types";

/** The most events `events_list` gives at once. */
export const MAX_EVENTS_PAGE = 200;

const id = z.string().uuid();

export const EventsListArgsSchema = z
  .object({
    after: z.number().int().min(0).optional(),
    types: z.array(z.enum(ACCOUNT_EVENT_TYPES)).min(1).optional(),
    contactId: id.optional(),
    dealId: id.optional(),
    batchId: id.optional(),
    limit: z.number().int().min(1).max(MAX_EVENTS_PAGE).default(50),
  })
  .strict();
