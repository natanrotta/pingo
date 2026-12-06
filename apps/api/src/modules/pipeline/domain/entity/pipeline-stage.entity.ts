import type {
  PipelineStageDTO,
  PipelineStageKind,
  TagColor,
} from "@pingo/shared-types";
import { pipelineStageFixed } from "../value-object/pipeline-errors";

export interface PipelineStageProps {
  id: string;
  accountId: string;
  pipelineId: string;
  name: string;
  color: TagColor;
  kind: PipelineStageKind;
  position: number;
}

/** A stage before it exists. */
export type NewPipelineStage = Pick<
  PipelineStageProps,
  "name" | "color" | "kind" | "position"
>;

/** A column of a pipeline. Base (ENTRY) is always the first and Concluído
 *  (EXIT) the last; neither is renamed, recolored, moved or deleted. */
export class PipelineStage {
  constructor(private readonly props: PipelineStageProps) {}

  get id(): string {
    return this.props.id;
  }

  get pipelineId(): string {
    return this.props.pipelineId;
  }

  get name(): string {
    return this.props.name;
  }

  get color(): TagColor {
    return this.props.color;
  }

  get kind(): PipelineStageKind {
    return this.props.kind;
  }

  get position(): number {
    return this.props.position;
  }

  get isExit(): boolean {
    return this.props.kind === "EXIT";
  }

  get isFixed(): boolean {
    return this.props.kind !== "CUSTOM";
  }

  /** Before a rename, a new color, a move or a delete. */
  public assertEditable(): void {
    if (this.isFixed) throw pipelineStageFixed();
  }

  public toJSON(): PipelineStageDTO {
    return {
      id: this.id,
      pipelineId: this.props.pipelineId,
      name: this.props.name,
      color: this.props.color,
      kind: this.props.kind,
      position: this.props.position,
    };
  }
}
