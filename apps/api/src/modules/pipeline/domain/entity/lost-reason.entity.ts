import type { LostReasonDTO } from "@pingo/shared-types";

export interface LostReasonProps {
  id: string;
  accountId: string;
  label: string;
}

/** A reason a deal was lost: an option of the account. A deal lost with it
 *  keeps its label as it was then. */
export class LostReason {
  constructor(private readonly props: LostReasonProps) {}

  get id(): string {
    return this.props.id;
  }

  get label(): string {
    return this.props.label;
  }

  public toJSON(): LostReasonDTO {
    return { id: this.id, label: this.label };
  }
}
