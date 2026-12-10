// Inbound webhooks of a pipeline: each JSON POST to `/api/hooks/:publicId`
// creates a contact (or reuses the one with that e-mail or phone) and, in
// `CONTACT_AND_DEAL`, an open deal in the stage picked.

/** What each submission creates. */
export const PIPELINE_WEBHOOK_MODES = ["CONTACT", "CONTACT_AND_DEAL"] as const;
export type PipelineWebhookMode = (typeof PIPELINE_WEBHOOK_MODES)[number];

/** The contact's fields a JSON key can fill, each at most once. */
export const PIPELINE_WEBHOOK_FIELDS = ["name", "phone", "email"] as const;
export type PipelineWebhookField = (typeof PIPELINE_WEBHOOK_FIELDS)[number];

export const PIPELINE_WEBHOOK_LIMITS = {
  nameMax: 80,
  /** A JSON key, or a dotted path into nested objects (`lead.telefone`). */
  keyMax: 120,
  tagsMax: 20,
  /** Webhooks per pipeline. */
  perPipeline: 20,
} as const;

/** The prefix of the URL's id and of the optional token. */
export const PIPELINE_WEBHOOK_ID_PREFIX = "wh_";
export const PIPELINE_WEBHOOK_TOKEN_PREFIX = "whsec_";

/** One line of the field mapping: the JSON key and the field it fills. */
export interface PipelineWebhookFieldMapDTO {
  key: string;
  field: PipelineWebhookField;
}

/** A webhook, as its owner sees it in the dashboard. */
export interface PipelineWebhookDTO {
  id: string;
  pipelineId: string;
  /** In the URL: `/api/hooks/<publicId>`. */
  publicId: string;
  name: string;
  mode: PipelineWebhookMode;
  /** The stage a deal enters; null in `CONTACT`, or when the stage was
   *  deleted (a deal then enters the entry stage). */
  stageId: string | null;
  fields: PipelineWebhookFieldMapDTO[];
  contactTagIds: string[];
  dealTagIds: string[];
  reuseContact: boolean;
  isActive: boolean;
  /** The token the sender must give (header `Authorization: Bearer <token>`
   *  or `?token=<token>`); null when the URL alone is enough. */
  token: string | null;
  receivedCount: number;
  lastReceivedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

/** `GET /pipeline/pipelines/:pipelineId/webhooks` 200. */
export interface PipelineWebhookListDTO {
  webhooks: PipelineWebhookDTO[];
}

/** `POST /pipeline/pipelines/:pipelineId/webhooks` and
 *  `PUT /pipeline/webhooks/:id` body: the whole webhook. `pipelineId` (on PUT)
 *  moves it to another pipeline of the account; `stageId` is required in
 *  `CONTACT_AND_DEAL` and must be one of the pipeline's stages other than
 *  Concluído. The fields map at least the phone or the e-mail. `requireToken`
 *  turned on makes a new token; kept on, the token stays. */
export interface SavePipelineWebhookRequestDTO {
  pipelineId?: string;
  name: string;
  mode: PipelineWebhookMode;
  stageId?: string | null;
  fields: PipelineWebhookFieldMapDTO[];
  contactTagIds: string[];
  dealTagIds: string[];
  reuseContact: boolean;
  requireToken: boolean;
}

/** `PATCH /pipeline/webhooks/:id/active` body. Answers the webhook. */
export interface SetPipelineWebhookActiveRequestDTO {
  isActive: boolean;
}

/** `POST /pipeline/webhooks/:id/test` body: a JSON object to simulate. */
export interface TestPipelineWebhookRequestDTO {
  payload: Record<string, unknown>;
}

/** `POST /pipeline/webhooks/:id/test` 200: what a submission with this JSON
 *  would create, without creating anything. `error` is the code the real
 *  submission would answer (e.g. `PIPELINE_WEBHOOK_CONTACT_UNREACHABLE`). */
export interface PipelineWebhookTestResultDTO {
  contact: { name: string | null; phone: string | null; email: string | null };
  /** Reused: the live contact with that e-mail or phone, by its name. */
  existingContactName: string | null;
  /** The deal's place, in `CONTACT_AND_DEAL`. */
  deal: { pipelineName: string; stageName: string } | null;
  /** Keys of the JSON that no line maps (top-level keys only). */
  ignoredKeys: string[];
  error: string | null;
}

/** `POST /api/hooks/:publicId` 201 (`{ ok: true, data }`). */
export interface PipelineWebhookReceiptDTO {
  contactId: string;
  contactCreated: boolean;
  /** null in `CONTACT`; the open deal kept when the contact already had one
   *  in the pipeline. */
  dealId: string | null;
  dealCreated: boolean;
}
