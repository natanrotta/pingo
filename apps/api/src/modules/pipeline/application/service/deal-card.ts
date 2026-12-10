import type { DealCardDTO } from "@pingo/shared-types";
import type { DealCard } from "@modules/pipeline/domain/repository/deals-repository.interface";

export const dealCardDTO = (card: DealCard): DealCardDTO => ({
  id: card.id,
  pipelineId: card.pipelineId,
  stageId: card.stageId,
  status: card.status,
  stageEnteredAt: card.stageEnteredAt.toISOString(),
  lostReason: card.lostReason,
  closedAt: card.closedAt?.toISOString() ?? null,
  valueCents: card.valueCents,
  description: card.description,
  contact: card.contact,
  contactTags: card.contactTags,
  dealTags: card.dealTags,
  assignee: card.assignee,
  createdAt: card.createdAt.toISOString(),
});
