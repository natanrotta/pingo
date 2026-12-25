import type {
  EmailRecipientDTO,
  EmailRecipientEventDTO,
  EmailRecipientStatus,
} from "@pingo/shared-types";

export interface EmailRecipientProps {
  id: string;
  campaignId: string;
  contactId: string;
  email: string;
  status: EmailRecipientStatus;
  error: string | null;
  sentAt: Date | null;
  deliveredAt: Date | null;
  openedAt: Date | null;
  clickedAt: Date | null;
  /** The event the list was filtered by. */
  event?: EmailRecipientEventDTO | null;
}

/** One contact of a campaign. */
export class EmailRecipient {
  constructor(private readonly props: EmailRecipientProps) {}

  get id(): string {
    return this.props.id;
  }

  get contactId(): string {
    return this.props.contactId;
  }

  /** `contactName` is the contact's name now (`null`: deleted): the row
   *  keeps only who it was sent to. */
  public toDTO(contactName: string | null): EmailRecipientDTO {
    return {
      id: this.props.id,
      contactId: this.props.contactId,
      name: contactName,
      email: this.props.email,
      status: this.props.status,
      error: this.props.error,
      sentAt: this.props.sentAt?.toISOString() ?? null,
      deliveredAt: this.props.deliveredAt?.toISOString() ?? null,
      openedAt: this.props.openedAt?.toISOString() ?? null,
      clickedAt: this.props.clickedAt?.toISOString() ?? null,
      event: this.props.event ?? null,
    };
  }
}
