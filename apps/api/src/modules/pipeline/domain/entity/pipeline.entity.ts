import type { PipelineDTO } from "@pingo/shared-types";
import type { NewPipelineStage } from "./pipeline-stage.entity";

export interface PipelineProps {
  id: string;
  accountId: string;
  groupId: string;
  name: string;
  position: number;
  /** Null tells nothing of a deal that stays in a stage. */
  stalledDays: number | null;
  createdAt: Date;
  updatedAt: Date;
}

/** An origin: one board, with its own stages and deals. */
export class Pipeline {
  constructor(private readonly props: PipelineProps) {}

  /** What every pipeline is born with: Base and Concluído, the stages the
   *  user cannot change. The others are added later. */
  static initialStages(): NewPipelineStage[] {
    return [
      { name: "Base", color: "gray", kind: "ENTRY", position: 0 },
      { name: "Concluído", color: "green", kind: "EXIT", position: 1 },
    ];
  }

  get id(): string {
    return this.props.id;
  }

  get groupId(): string {
    return this.props.groupId;
  }

  get name(): string {
    return this.props.name;
  }

  get position(): number {
    return this.props.position;
  }

  get stalledDays(): number | null {
    return this.props.stalledDays;
  }

  public toJSON(): PipelineDTO {
    return {
      id: this.id,
      groupId: this.props.groupId,
      name: this.props.name,
      position: this.props.position,
      stalledDays: this.props.stalledDays,
    };
  }
}
