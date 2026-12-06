import type { PipelineGroupDTO, TagColor } from "@pingo/shared-types";
import { pipelineGroupDefault } from "../value-object/pipeline-errors";

export interface PipelineGroupProps {
  id: string;
  accountId: string;
  name: string;
  color: TagColor;
  emoji: string;
  isDefault: boolean;
  position: number;
  createdAt: Date;
  updatedAt: Date;
}

/** A folder of pipelines in the selector. Each account has one default
 *  group, where a pipeline with no group goes. */
export class PipelineGroup {
  constructor(private readonly props: PipelineGroupProps) {}

  get id(): string {
    return this.props.id;
  }

  get name(): string {
    return this.props.name;
  }

  get isDefault(): boolean {
    return this.props.isDefault;
  }

  get position(): number {
    return this.props.position;
  }

  /** Its pipelines go to the default group before it goes. */
  public assertDeletable(): void {
    if (this.props.isDefault) throw pipelineGroupDefault();
  }

  public toJSON(): PipelineGroupDTO {
    return {
      id: this.id,
      name: this.props.name,
      color: this.props.color,
      emoji: this.props.emoji,
      isDefault: this.props.isDefault,
      position: this.props.position,
    };
  }
}
