import { z } from "zod";
import {
  DEAL_PAGE_SIZE,
  DEAL_SORTS,
  DEAL_STATUSES,
  MAX_DEAL_LOST_REASON_LENGTH,
  MAX_CONTACTS_PER_BATCH,
  MAX_DEAL_TAGS,
  TAG_MATCHES,
} from "@pingo/shared-types";

const unique = <T>(values: T[]): T[] => [...new Set(values)];

const tagIdsField = z
  .array(z.string().uuid())
  .max(MAX_DEAL_TAGS)
  .transform(unique);
const statusField = z.enum(DEAL_STATUSES);
/** Trimmed; empty is none. */
const lostReasonField = z.string().trim().max(MAX_DEAL_LOST_REASON_LENGTH);

const filterFields = {
  search: z.string().trim().max(200).optional(),
  tagIds: tagIdsField.optional(),
  statuses: z
    .array(statusField)
    .max(DEAL_STATUSES.length)
    .transform(unique)
    .optional(),
};

export const DealFilterDTOSchema = z.object(filterFields).strict();

export type DealFilterDTO = z.infer<typeof DealFilterDTOSchema>;

export const ListDealsDTOSchema = z
  .object({
    ...filterFields,
    stageId: z.string().uuid(),
    sort: z.enum(DEAL_SORTS).default("manual"),
    cursor: z.string().max(200).optional(),
    limit: z.number().int().min(1).max(DEAL_PAGE_SIZE).default(DEAL_PAGE_SIZE),
  })
  .strict();

export type ListDealsDTO = z.infer<typeof ListDealsDTOSchema>;

export const CreateDealDTOSchema = z
  .object({
    contactId: z.string().uuid(),
    stageId: z.string().uuid(),
    status: statusField.default("OPEN"),
    lostReason: lostReasonField.optional(),
    tagIds: tagIdsField.default([]),
  })
  .strict();

export type CreateDealDTO = z.infer<typeof CreateDealDTOSchema>;

export const UpdateDealStatusDTOSchema = z
  .object({ status: statusField, lostReason: lostReasonField.optional() })
  .strict();

export type UpdateDealStatusDTO = z.infer<typeof UpdateDealStatusDTOSchema>;

export const MoveDealDTOSchema = z
  .object({
    stageId: z.string().uuid(),
    beforeId: z.string().uuid().optional(),
    afterId: z.string().uuid().optional(),
  })
  .strict();

export type MoveDealDTO = z.infer<typeof MoveDealDTOSchema>;

export const SetDealTagsDTOSchema = z.object({ tagIds: tagIdsField }).strict();

export type SetDealTagsDTO = z.infer<typeof SetDealTagsDTOSchema>;

const contactIdsField = z
  .array(z.string().uuid())
  .min(1)
  .max(MAX_CONTACTS_PER_BATCH)
  .transform(unique);

/** Picked contacts, or every contact a filter of the base matches. */
export const ImportDealsDTOSchema = z.union([
  z
    .object({ stageId: z.string().uuid(), contactIds: contactIdsField })
    .strict(),
  z
    .object({
      stageId: z.string().uuid(),
      filter: z
        .object({
          search: z.string().trim().max(200).optional(),
          tagIds: z
            .array(z.string().uuid())
            .max(50)
            .transform(unique)
            .optional(),
          tagMatch: z.enum(TAG_MATCHES).default("any"),
        })
        .strict(),
    })
    .strict(),
]);

export type ImportDealsDTO = z.infer<typeof ImportDealsDTOSchema>;

export const PipelineContactsDTOSchema = z
  .object({ contactIds: contactIdsField })
  .strict();

export type PipelineContactsDTO = z.infer<typeof PipelineContactsDTOSchema>;
