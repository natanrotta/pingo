import type { AssigneeDTO, DealNoteDTO } from "@pingo/shared-types";

export interface DealNoteProps {
  id: string;
  dealId: string;
  text: string;
  author: AssigneeDTO | null;
  createdAt: Date;
}

/** What a member or an agent wrote about a deal: never edited nor deleted. */
export class DealNote {
  constructor(private readonly props: DealNoteProps) {}

  get id(): string {
    return this.props.id;
  }

  get text(): string {
    return this.props.text;
  }

  public toJSON(): DealNoteDTO {
    const { createdAt, ...note } = this.props;
    return { ...note, createdAt: createdAt.toISOString() };
  }
}
