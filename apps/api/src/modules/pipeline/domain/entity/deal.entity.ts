import type { AssigneeDTO, DealDTO, DealStatus } from "@pingo/shared-types";
import { InternalError } from "@shared/error";
import { dealStatusStageMismatch } from "../value-object/pipeline-errors";
import type { PipelineStage } from "./pipeline-stage.entity";

export interface DealProps {
  id: string;
  accountId: string;
  pipelineId: string;
  stageId: string;
  contactId: string;
  status: DealStatus;
  position: string;
  stageEnteredAt: Date;
  /** The stage it was in when it closed; null once that stage is gone. */
  reopenStageId: string | null;
  lostReason: string | null;
  closedAt: Date | null;
  /** What it is worth, in cents; null when not told. */
  valueCents: number | null;
  /** Rich text as HTML; null when empty. */
  description: string | null;
  tagIds: string[];
  /** Who owns it, with the name it has now; null is nobody. */
  assignee: AssigneeDTO | null;
  createdAt: Date;
  updatedAt: Date;
}

/** What a move, a close or a reopen changes: what the repository saves. */
export type DealState = Pick<
  DealProps,
  | "stageId"
  | "status"
  | "position"
  | "stageEnteredAt"
  | "reopenStageId"
  | "lostReason"
  | "closedAt"
>;

/** The reason a deal keeps: only a lost one, trimmed, empty is none. */
export const lostReasonFor = (
  status: DealStatus,
  reason: string | null | undefined,
): string | null => (status === "LOST" ? reason?.trim() || null : null);

/**
 * A contact inside a pipeline. An open deal is never in Concluído (the EXIT
 * stage) and a won or lost one is always there. Each transition returns a new
 * deal; `stageEnteredAt` changes only when the stage does.
 */
export class Deal {
  constructor(private readonly props: DealProps) {}

  /** Where a new deal may start: an open deal is never in Concluído. */
  public static assertOpensIn(stage: PipelineStage): void {
    if (stage.isExit) throw dealStatusStageMismatch();
  }

  get id(): string {
    return this.props.id;
  }

  get pipelineId(): string {
    return this.props.pipelineId;
  }

  get stageId(): string {
    return this.props.stageId;
  }

  get contactId(): string {
    return this.props.contactId;
  }

  get status(): DealStatus {
    return this.props.status;
  }

  get position(): string {
    return this.props.position;
  }

  get stageEnteredAt(): Date {
    return this.props.stageEnteredAt;
  }

  get reopenStageId(): string | null {
    return this.props.reopenStageId;
  }

  get lostReason(): string | null {
    return this.props.lostReason;
  }

  get closedAt(): Date | null {
    return this.props.closedAt;
  }

  get valueCents(): number | null {
    return this.props.valueCents;
  }

  get description(): string | null {
    return this.props.description;
  }

  get assignee(): AssigneeDTO | null {
    return this.props.assignee;
  }

  get isOpen(): boolean {
    return this.props.status === "OPEN";
  }

  get state(): DealState {
    const { stageId, status, position, stageEnteredAt } = this.props;
    const { reopenStageId, lostReason, closedAt } = this.props;
    return {
      stageId,
      status,
      position,
      stageEnteredAt,
      reopenStageId,
      lostReason,
      closedAt,
    };
  }

  /** To another place: the same stage (a new order) or another one. Out of
   *  Concluído it opens again; an open deal never goes into it (it closes). */
  public moveTo(stage: PipelineStage, position: string, now: Date): Deal {
    this.assertSamePipeline(stage);
    if (stage.isExit) {
      if (this.isOpen) throw dealStatusStageMismatch();
      return this.with({ ...this.enter(stage, now), position });
    }
    return this.with({
      ...this.enter(stage, now),
      position,
      status: "OPEN",
      reopenStageId: null,
      lostReason: null,
      closedAt: null,
    });
  }

  /** Won or lost: into Concluído, remembering where it was. A closed deal
   *  that only changes between won and lost keeps its place; sent the status
   *  it has, it keeps the date it closed (and, lost, its reason when none is
   *  sent). */
  public close(
    status: Exclude<DealStatus, "OPEN">,
    exit: PipelineStage,
    position: string,
    lostReason: string | null,
    now: Date,
  ): Deal {
    this.assertSamePipeline(exit);
    if (!exit.isExit) throw dealStatusStageMismatch();
    const reason = lostReasonFor(status, lostReason);
    if (!this.isOpen) {
      if (status === this.props.status) {
        return this.with({
          lostReason: reason ?? this.props.lostReason,
          closedAt: this.props.closedAt ?? now,
        });
      }
      return this.with({ status, lostReason: reason, closedAt: now });
    }
    return this.with({
      ...this.enter(exit, now),
      position,
      status,
      reopenStageId: this.props.stageId,
      lostReason: reason,
      closedAt: now,
    });
  }

  /** The stage a closed deal reopens in: the one it closed from, or Base
   *  once that stage is gone. `stages` are the pipeline's. */
  public reopenStage(stages: PipelineStage[]): PipelineStage {
    const from = stages.find(
      (stage) => stage.id === this.props.reopenStageId && !stage.isExit,
    );
    const target = from ?? stages.find((stage) => stage.kind === "ENTRY");
    if (!target) throw new InternalError("A pipeline without Base");
    return target;
  }

  /** Open again, in `reopenStage`. Only a won or lost deal reopens. */
  public reopen(stage: PipelineStage, position: string, now: Date): Deal {
    if (this.isOpen || stage.isExit) throw dealStatusStageMismatch();
    return this.moveTo(stage, position, now);
  }

  /** The stage a change of status takes the deal to: Concluído when it
   *  closes, `reopenStage` when it opens; null when it stays where it is
   *  (the same status, or won ↔ lost). `stages` are the pipeline's. */
  public statusTarget(
    status: DealStatus,
    stages: PipelineStage[],
  ): PipelineStage | null {
    if (status === "OPEN") return this.isOpen ? null : this.reopenStage(stages);
    if (!this.isOpen) return null;
    return Deal.exitOf(stages);
  }

  /** The deal with another status, at `position` of `statusTarget` (unused
   *  when it stays where it is). */
  public withStatus(
    status: DealStatus,
    lostReason: string | null,
    stages: PipelineStage[],
    position: string,
    now: Date,
  ): Deal {
    if (status !== "OPEN") {
      return this.close(status, Deal.exitOf(stages), position, lostReason, now);
    }
    if (this.isOpen) return this;
    return this.reopen(this.reopenStage(stages), position, now);
  }

  public static exitOf(stages: PipelineStage[]): PipelineStage {
    const exit = stages.find((stage) => stage.isExit);
    if (!exit) throw new InternalError("A pipeline without Concluído");
    return exit;
  }

  public toJSON(): DealDTO {
    return {
      id: this.id,
      pipelineId: this.props.pipelineId,
      stageId: this.props.stageId,
      contactId: this.props.contactId,
      status: this.props.status,
      position: this.props.position,
      stageEnteredAt: this.props.stageEnteredAt.toISOString(),
      lostReason: this.props.lostReason,
      closedAt: this.props.closedAt?.toISOString() ?? null,
      tagIds: this.props.tagIds,
      assignee: this.props.assignee,
      createdAt: this.props.createdAt.toISOString(),
      updatedAt: this.props.updatedAt.toISOString(),
    };
  }

  private enter(
    stage: PipelineStage,
    now: Date,
  ): Pick<DealState, "stageId" | "stageEnteredAt"> {
    const same = stage.id === this.props.stageId;
    return {
      stageId: stage.id,
      stageEnteredAt: same ? this.props.stageEnteredAt : now,
    };
  }

  private assertSamePipeline(stage: PipelineStage): void {
    if (stage.pipelineId !== this.props.pipelineId) {
      throw new InternalError("A stage of another pipeline");
    }
  }

  private with(changes: Partial<DealState>): Deal {
    return new Deal({ ...this.props, ...changes });
  }
}
