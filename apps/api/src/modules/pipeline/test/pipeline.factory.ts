import {
  Deal,
  type DealProps,
} from "@modules/pipeline/domain/entity/deal.entity";
import {
  Pipeline,
  type PipelineProps,
} from "@modules/pipeline/domain/entity/pipeline.entity";
import {
  PipelineGroup,
  type PipelineGroupProps,
} from "@modules/pipeline/domain/entity/pipeline-group.entity";
import {
  PipelineStage,
  type PipelineStageProps,
} from "@modules/pipeline/domain/entity/pipeline-stage.entity";
import {
  PipelineWebhook,
  type PipelineWebhookProps,
} from "@modules/pipeline/domain/entity/pipeline-webhook.entity";

const CREATED = new Date("2026-01-01T12:00:00Z");

export const makePipelineGroup = (
  overrides: Partial<PipelineGroupProps> = {},
): PipelineGroup =>
  new PipelineGroup({
    id: "group-1",
    accountId: "account-1",
    name: "Geral",
    color: "gray",
    emoji: "🚀",
    isDefault: false,
    position: 0,
    createdAt: CREATED,
    updatedAt: CREATED,
    ...overrides,
  });

export const makePipeline = (
  overrides: Partial<PipelineProps> = {},
): Pipeline =>
  new Pipeline({
    id: "pipeline-1",
    accountId: "account-1",
    groupId: "group-1",
    name: "Inbound",
    position: 0,
    stalledDays: null,
    createdAt: CREATED,
    updatedAt: CREATED,
    ...overrides,
  });

export const makePipelineStage = (
  overrides: Partial<PipelineStageProps> = {},
): PipelineStage =>
  new PipelineStage({
    id: "stage-1",
    accountId: "account-1",
    pipelineId: "pipeline-1",
    name: "Qualificação",
    color: "blue",
    kind: "CUSTOM",
    position: 1,
    ...overrides,
  });

export const makeDeal = (overrides: Partial<DealProps> = {}): Deal =>
  new Deal({
    id: "deal-1",
    accountId: "account-1",
    pipelineId: "pipeline-1",
    stageId: "stage-1",
    contactId: "contact-1",
    status: "OPEN",
    position: "a0",
    stageEnteredAt: CREATED,
    reopenStageId: null,
    lostReason: null,
    closedAt: null,
    valueCents: null,
    tagIds: [],
    assignee: null,
    createdAt: CREATED,
    updatedAt: CREATED,
    ...overrides,
  });

export const makePipelineWebhook = (
  overrides: Partial<PipelineWebhookProps> = {},
): PipelineWebhook =>
  new PipelineWebhook({
    id: "webhook-1",
    accountId: "account-1",
    pipelineId: "pipeline-1",
    publicId: "wh_0123456789abcdef",
    name: "Formulário do site",
    mode: "CONTACT_AND_DEAL",
    stageId: "stage-1",
    fields: [
      { key: "nome", field: "name" },
      { key: "telefone", field: "phone" },
      { key: "email", field: "email" },
    ],
    contactTagIds: [],
    dealTagIds: [],
    reuseContact: true,
    isActive: true,
    assignee: null,
    isAssigneeAvailable: true,
    sealedToken: null,
    receivedCount: 0,
    lastReceivedAt: null,
    createdAt: CREATED,
    updatedAt: CREATED,
    ...overrides,
  });
