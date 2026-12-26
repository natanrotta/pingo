import { selectionIds } from "@shared/util/bulk";
import { z } from "zod";
import {
  DEAL_PAGE_SIZE,
  DEAL_SORTS,
  DEAL_STATUSES,
  MAX_CONTACTS_PER_BATCH,
  MAX_DEAL_NOTE_LENGTH,
  MAX_DEAL_TAGS,
  MAX_DEAL_VALUE_CENTS,
  TAG_MATCHES,
} from "@pingo/shared-types";
import { NewRecordCustomFieldsDTOSchema } from "@modules/custom-fields/application/dto/custom-field.dto";

const unique = <T>(values: T[]): T[] => [...new Set(values)];

const tagIdsField = z
  .array(z.string().uuid())
  .max(MAX_DEAL_TAGS)
  .transform(unique);
const statusField = z.enum(DEAL_STATUSES);
/** One of the account's lost reasons; kept only when lost. */
const lostReasonIdField = z.string().uuid();

/** Integer cents; null clears it. */
const valueCentsField = z
  .number()
  .int()
  .min(0)
  .max(MAX_DEAL_VALUE_CENTS)
  .nullable();

/** With any user, with nobody, or with one agent. */
const assigneeFilterField = z.union([
  z.literal("user"),
  z.literal("none"),
  z.object({ agentId: z.string().uuid() }).strict(),
]);

const filterFields = {
  search: z.string().trim().max(200).optional(),
  tagIds: tagIdsField.optional(),
  statuses: z
    .array(statusField)
    .max(DEAL_STATUSES.length)
    .transform(unique)
    .optional(),
  assignee: assigneeFilterField.optional(),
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
    lostReasonId: lostReasonIdField.optional(),
    tagIds: tagIdsField.default([]),
    valueCents: valueCentsField.optional(),
    customFields: NewRecordCustomFieldsDTOSchema.optional(),
  })
  .strict();

export type CreateDealDTO = z.infer<typeof CreateDealDTOSchema>;

export const UpdateDealStatusDTOSchema = z
  .object({ status: statusField, lostReasonId: lostReasonIdField.optional() })
  .strict();

export const BulkDealsDTOSchema = z.discriminatedUnion("action", [
  z
    .object({
      ids: selectionIds,
      action: z.enum(["tag", "untag"]),
      tagId: z.string().uuid(),
    })
    .strict(),
  z
    .object({
      ids: selectionIds,
      action: z.literal("move"),
      stageId: z.string().uuid(),
    })
    .strict(),
  UpdateDealStatusDTOSchema.extend({
    ids: selectionIds,
    action: z.literal("status"),
  }),
  z.object({ ids: selectionIds, action: z.literal("delete") }).strict(),
]);
export type BulkDealsDTO = z.infer<typeof BulkDealsDTOSchema>;

export type UpdateDealStatusDTO = z.infer<typeof UpdateDealStatusDTOSchema>;

export const UpdateDealDTOSchema = z
  .object({ valueCents: valueCentsField })
  .strict();

export type UpdateDealDTO = z.infer<typeof UpdateDealDTOSchema>;

export const MoveDealDTOSchema = z
  .object({
    stageId: z.string().uuid(),
    beforeId: z.string().uuid().optional(),
    afterId: z.string().uuid().optional(),
  })
  .strict();

export type MoveDealDTO = z.infer<typeof MoveDealDTOSchema>;

/** `user` is the user of the session; null leaves it with nobody. */
export const SetDealAssigneeDTOSchema = z
  .object({
    assignee: z
      .union([
        z.object({ type: z.literal("user") }).strict(),
        z
          .object({ type: z.literal("agent"), agentId: z.string().uuid() })
          .strict(),
      ])
      .nullable(),
  })
  .strict();

export type SetDealAssigneeDTO = z.infer<typeof SetDealAssigneeDTOSchema>;

export const SetDealTagsDTOSchema = z.object({ tagIds: tagIdsField }).strict();

export type SetDealTagsDTO = z.infer<typeof SetDealTagsDTOSchema>;

/** Plain text: what is around it is not part of it. */
export const CreateDealNoteDTOSchema = z
  .object({ text: z.string().trim().min(1).max(MAX_DEAL_NOTE_LENGTH) })
  .strict();

export type CreateDealNoteDTO = z.infer<typeof CreateDealNoteDTOSchema>;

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

export const ContactDealsQuery = z
  .object({
    paged: z.literal("1").optional(),
    cursor: z
      .string()
      .max(256)
      .transform((raw, ctx) => {
        try {
          const [at, id, scope] = z
            .tuple([
              z.string().datetime(),
              z.string().uuid(),
              z.string().regex(/^[a-f0-9]{20}$/),
            ])
            .parse(JSON.parse(Buffer.from(raw, "base64url").toString("utf8")));
          return { at: new Date(at), id, scope };
        } catch {
          ctx.addIssue({
            code: "custom",
            message: "Invalid contact deal cursor",
          });
          return z.NEVER;
        }
      })
      .optional(),
  })
  .strict();
