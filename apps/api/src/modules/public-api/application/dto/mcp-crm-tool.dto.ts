import { z } from "zod";
import {
  AGENT_KEY_PATTERN,
  DEAL_STATUSES,
  MAX_CONTACTS_PER_BATCH,
  MAX_STAGES_PER_PIPELINE,
  TAG_MATCHES,
} from "@pingo/shared-types";
import {
  CreateContactDTOSchema,
  ImportContactsDTOSchema,
  UpdateContactDTOSchema,
} from "@modules/contacts/application/dto/contact.dto";
import {
  CreateTagDTOSchema,
  UpdateTagDTOSchema,
} from "@modules/contacts/application/dto/tag.dto";
import {
  CreateDealDTOSchema,
  CreateDealNoteDTOSchema,
  DealFilterDTOSchema,
  ListDealsDTOSchema,
  UpdateDealDTOSchema,
} from "@modules/pipeline/application/dto/deal.dto";
import { CreatePipelineDTOSchema } from "@modules/pipeline/application/dto/pipeline.dto";
import { CreatePipelineGroupDTOSchema } from "@modules/pipeline/application/dto/pipeline-group.dto";
import { SavePipelineStagesDTOSchema } from "@modules/pipeline/application/dto/pipeline-stages.dto";
import { PickerPageQuerySchema } from "@shared/dto/common.dto";

const unique = <T>(values: T[]): T[] => [...new Set(values)];
const id = z.string().uuid();
const contactIds = z
  .array(id)
  .min(1)
  .max(MAX_CONTACTS_PER_BATCH)
  .transform(unique);

const NOTHING_TO_CHANGE = { message: "Nothing to change" };
const sent = (body: Record<string, unknown>): boolean =>
  Object.values(body).some((value) => value !== undefined);

// ------------------------------------------------------------------
// Contacts and tags
// ------------------------------------------------------------------

export const ContactsGetArgsSchema = z.object({ contactId: id }).strict();

/** No tool reads or writes custom fields yet. */
export const ContactsCreateArgsSchema = CreateContactDTOSchema.omit({
  customFields: true,
}).strict();

/** The avatar is the user's to pick: an agent changes who the contact is. */
export const ContactsUpdateArgsSchema = UpdateContactDTOSchema.omit({
  avatarRef: true,
})
  .extend({ contactId: id })
  .strict()
  .refine(({ contactId: _contactId, ...changes }) => sent(changes), {
    ...NOTHING_TO_CHANGE,
  });

export const ContactsImportArgsSchema = ImportContactsDTOSchema;

/** One tag, added to (`contacts_tag`) or taken off (`contacts_untag`) some
 *  contacts. */
export const ContactsTagArgsSchema = z
  .object({ contactIds, tagId: id })
  .strict();

export const ContactsDeleteArgsSchema = z.object({ contactIds }).strict();

export const TagsCreateArgsSchema = CreateTagDTOSchema;

export const TagsUpdateArgsSchema = z
  .object({ tagId: id })
  .merge(UpdateTagDTOSchema.innerType())
  .strict()
  .refine(({ tagId: _tagId, ...changes }) => sent(changes), {
    ...NOTHING_TO_CHANGE,
  });

export const TagsDeleteArgsSchema = z.object({ tagId: id }).strict();

// ------------------------------------------------------------------
// Deals and pipelines: what an agent reads
// ------------------------------------------------------------------

export const PipelinesListArgsSchema = z.object({}).strict();

/** How far back "stopped for N days" looks: ten years. */
const MAX_STOPPED_DAYS = 3650;

/** One stage or, without `stageId`, the whole pipeline. `me` is the agent of
 *  the connection. With no `sort`, a stage comes in the board's order and
 *  the whole pipeline by the time in the stage, the longest first. */
export const DealsListArgsSchema = ListDealsDTOSchema.extend({
  pipelineId: id,
  stageId: id.optional(),
  contactId: id.optional(),
  stoppedDays: z.number().int().min(0).max(MAX_STOPPED_DAYS).optional(),
  sort: ListDealsDTOSchema.shape.sort.removeDefault().optional(),
  assignee: z
    .union([z.literal("me"), DealFilterDTOSchema.shape.assignee.unwrap()])
    .optional(),
}).strict();

export const DealsGetArgsSchema = z.object({ dealId: id }).strict();

export const DealsHistoryArgsSchema = z
  .object({ dealId: id, limit: z.number().int().min(1).max(200).optional() })
  .strict();

export const DealsLostReasonsArgsSchema = PickerPageQuerySchema;

// ------------------------------------------------------------------
// Deals and pipelines: what an agent asks for
// ------------------------------------------------------------------

/** Always open: closing a deal is `deals_set_status`, with its own policy. */
export const DealsCreateArgsSchema = CreateDealDTOSchema.omit({
  status: true,
  lostReasonId: true,
  customFields: true,
})
  .extend({ pipelineId: id })
  .strict();

/** Picked contacts, or every contact a filter of the base matches: exactly
 *  one of the two. */
export const DealsImportArgsSchema = z
  .object({
    pipelineId: id,
    stageId: id,
    contactIds: contactIds.optional(),
    filter: z
      .object({
        search: z.string().trim().max(200).optional(),
        tagIds: z.array(id).max(50).transform(unique).optional(),
        tagMatch: z.enum(TAG_MATCHES).default("any"),
      })
      .strict()
      .optional(),
  })
  .strict()
  .refine(
    (body) => (body.contactIds === undefined) !== (body.filter === undefined),
    {
      message: "Send contactIds or filter, not both",
    },
  );

/** `fromStageId` is where the agent saw the deal: when it is sent, a deal
 *  that is no longer there is not moved. */
export const DealsMoveArgsSchema = z
  .object({ dealId: id, stageId: id, fromStageId: id.optional() })
  .strict();

export const DealsSetStatusArgsSchema = z
  .object({
    dealId: id,
    status: z.enum(DEAL_STATUSES),
    lostReasonId: id.optional(),
  })
  .strict()
  .refine((body) => body.status === "LOST" || body.lostReasonId === undefined, {
    message: "lostReasonId goes with the status LOST",
    path: ["lostReasonId"],
  });

export const DealsClaimArgsSchema = z.object({ dealId: id }).strict();

export const DealsDeleteArgsSchema = z.object({ dealId: id }).strict();

/** To another agent (by the key of its URL), to the account's user, or to
 *  nobody. */
export const DealsAssignArgsSchema = z
  .object({
    dealId: id,
    to: z.enum(["agent", "user", "nobody"]),
    agentKey: z.string().trim().regex(AGENT_KEY_PATTERN).optional(),
  })
  .strict()
  .refine((body) => (body.to === "agent") === (body.agentKey !== undefined), {
    message: "agentKey goes with to: agent, and only with it",
    path: ["agentKey"],
  });

/** The deal's own fields and its own tags (all of them). */
export const DealsUpdateArgsSchema = UpdateDealDTOSchema.partial()
  .extend({
    dealId: id,
    tagIds: CreateDealDTOSchema.shape.tagIds.removeDefault().optional(),
  })
  .strict()
  .refine(({ dealId: _dealId, ...changes }) => sent(changes), {
    ...NOTHING_TO_CHANGE,
  });

export const DealsNotesAddArgsSchema = CreateDealNoteDTOSchema.extend({
  dealId: id,
}).strict();

/** `expectedStageIds` are the stages the agent read (the two fixed ones may
 *  be among them): when sent, a pipeline whose stages are no longer those is
 *  not saved. */
export const PipelinesSaveStagesArgsSchema = z
  .object({
    pipelineId: id,
    expectedStageIds: z
      .array(id)
      .max(MAX_STAGES_PER_PIPELINE)
      .transform(unique)
      .optional(),
  })
  .merge(SavePipelineStagesDTOSchema.innerType())
  .strict()
  .refine(
    ({ stages }) => {
      const ids = stages.flatMap((stage) => (stage.id ? [stage.id] : []));
      return new Set(ids).size === ids.length;
    },
    { message: "A stage is sent once", path: ["stages"] },
  );

export const PipelinesCreateArgsSchema = CreatePipelineDTOSchema;

export const PipelineGroupsCreateArgsSchema = CreatePipelineGroupDTOSchema;
