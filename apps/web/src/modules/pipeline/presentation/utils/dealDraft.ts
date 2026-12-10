import type {
  DealCard,
  DealStatus,
} from "@/modules/pipeline/domain/entities/Pipeline";

/** What the deal's form holds until it is saved. */
export interface DealDraft {
  status: DealStatus;
  stageId: string;
  valueCents: number | null;
  tagIds: string[];
  description: string | null;
}

export const draftOf = (deal: DealCard): DealDraft => ({
  status: deal.status,
  stageId: deal.stageId,
  valueCents: deal.valueCents,
  tagIds: deal.dealTags.map((tag) => tag.id),
  description: deal.description,
});

/** The same ids in the same order. */
export const sameIds = (a: string[], b: string[]) =>
  a.length === b.length && a.every((id, index) => id === b[index]);
