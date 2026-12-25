import type { AssigneeTarget } from "@modules/activity/domain/value-object/actor";
import { assigneeTarget } from "@modules/activity/domain/value-object/assignment";
import {
  type AssigneeDTO,
  isPipelineWebhookCustomLine,
  MAX_CUSTOM_TEMPLATES_PER_RECORD,
  PIPELINE_WEBHOOK_FIELDS,
  type PipelineWebhookDTO,
  type PipelineWebhookField,
  type PipelineWebhookFieldMapDTO,
  type PipelineWebhookMode,
} from "@pingo/shared-types";
import { pipelineWebhookInvalidMapping } from "../value-object/pipeline-errors";

/** What a submission needs of its webhook: the receiver reads it from the
 *  cache, so it carries nothing that changes on every submission. */
export interface PipelineWebhookConfig {
  id: string;
  accountId: string;
  pipelineId: string;
  publicId: string;
  name: string;
  mode: PipelineWebhookMode;
  /** Null in `CONTACT`, or when the stage was deleted. */
  stageId: string | null;
  fields: PipelineWebhookFieldMapDTO[];
  contactTagIds: string[];
  dealTagIds: string[];
  reuseContact: boolean;
  isActive: boolean;
  /** Who gets the leads, as chosen: it may not be available any more. */
  assignee: AssigneeTarget;
  /** Sealed under `webhookTokenContext(publicId)`; null when the URL alone
   *  is enough. */
  sealedToken: string | null;
}

export interface PipelineWebhookProps extends Omit<
  PipelineWebhookConfig,
  "assignee"
> {
  /** By name, as its owner sees it. */
  assignee: AssigneeDTO | null;
  isAssigneeAvailable: boolean;
  receivedCount: number;
  lastReceivedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

/** The context a webhook's token is sealed under: it opens for no other. */
export const webhookTokenContext = (publicId: string): string =>
  `pipeline-webhook:${publicId}`;

/** A line of the mapping as stored (the database, the cache), copied; null
 *  when it has another shape. */
export function webhookLineOf(
  stored: unknown,
): PipelineWebhookFieldMapDTO | null {
  const { key, field, kind, templateId, fieldId } = (stored ?? {}) as Record<
    string,
    unknown
  >;
  if (typeof key !== "string") return null;
  if (PIPELINE_WEBHOOK_FIELDS.includes(field as PipelineWebhookField)) {
    return { key, field: field as PipelineWebhookField };
  }
  return (kind === "contact" || kind === "deal") &&
    typeof templateId === "string" &&
    typeof fieldId === "string"
    ? { key, kind, templateId, fieldId }
    : null;
}

/** Each field at most once, the phone or the e-mail among them (a contact
 *  needs one of the two), and no more templates in a record than it takes
 *  (422 `PIPELINE_WEBHOOK_INVALID_MAPPING`). */
export function assertWebhookFields(
  fields: PipelineWebhookFieldMapDTO[],
): void {
  const custom = fields.filter(isPipelineWebhookCustomLine);
  const mapped = new Set(
    fields.map((line) =>
      isPipelineWebhookCustomLine(line)
        ? `${line.kind}:${line.fieldId}`
        : line.field,
    ),
  );
  if (mapped.size !== fields.length) throw pipelineWebhookInvalidMapping();
  for (const kind of ["contact", "deal"]) {
    const templates = new Set(
      custom
        .filter((line) => line.kind === kind)
        .map(({ templateId }) => templateId),
    );
    if (templates.size > MAX_CUSTOM_TEMPLATES_PER_RECORD) {
      throw pipelineWebhookInvalidMapping();
    }
  }
  if (!mapped.has("phone") && !mapped.has("email")) {
    throw pipelineWebhookInvalidMapping();
  }
}

/** An inbound webhook of a pipeline: each JSON POST to its public URL makes
 *  a contact (or reuses one) and, in `CONTACT_AND_DEAL`, an open deal. */
export class PipelineWebhook {
  constructor(private readonly props: PipelineWebhookProps) {}

  get id(): string {
    return this.props.id;
  }

  get accountId(): string {
    return this.props.accountId;
  }

  get pipelineId(): string {
    return this.props.pipelineId;
  }

  get publicId(): string {
    return this.props.publicId;
  }

  get name(): string {
    return this.props.name;
  }

  get mode(): PipelineWebhookMode {
    return this.props.mode;
  }

  get stageId(): string | null {
    return this.props.stageId;
  }

  get isActive(): boolean {
    return this.props.isActive;
  }

  get sealedToken(): string | null {
    return this.props.sealedToken;
  }

  get config(): PipelineWebhookConfig {
    const props = this.props;
    return {
      id: props.id,
      accountId: props.accountId,
      pipelineId: props.pipelineId,
      publicId: props.publicId,
      name: props.name,
      mode: props.mode,
      stageId: props.stageId,
      fields: props.fields.map((line) => ({ ...line })),
      contactTagIds: [...props.contactTagIds],
      dealTagIds: [...props.dealTagIds],
      reuseContact: props.reuseContact,
      isActive: props.isActive,
      assignee: assigneeTarget(props.assignee),
      sealedToken: props.sealedToken,
    };
  }

  /** `token` is the opened one: only its owner sees it. */
  public toJSON(token: string | null): PipelineWebhookDTO {
    return {
      id: this.props.id,
      pipelineId: this.props.pipelineId,
      publicId: this.props.publicId,
      name: this.props.name,
      mode: this.props.mode,
      stageId: this.props.stageId,
      fields: this.props.fields.map((line) => ({ ...line })),
      contactTagIds: [...this.props.contactTagIds],
      dealTagIds: [...this.props.dealTagIds],
      reuseContact: this.props.reuseContact,
      isActive: this.props.isActive,
      assignee: this.props.assignee,
      isAssigneeAvailable: this.props.isAssigneeAvailable,
      token,
      receivedCount: this.props.receivedCount,
      lastReceivedAt: this.props.lastReceivedAt?.toISOString() ?? null,
      createdAt: this.props.createdAt.toISOString(),
      updatedAt: this.props.updatedAt.toISOString(),
    };
  }
}
