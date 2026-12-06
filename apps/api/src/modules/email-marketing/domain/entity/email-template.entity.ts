import type { EmailTemplateDTO } from "@pingo/shared-types";

export interface EmailTemplateProps {
  id: string;
  accountId: string;
  name: string;
  subject: string;
  html: string;
  /** Campaigns made with it. */
  campaignCount: number;
  createdAt: Date;
  updatedAt: Date;
}

/** An HTML e-mail of the account: a name, a subject and the HTML. */
export class EmailTemplate {
  constructor(private readonly props: EmailTemplateProps) {}

  get id(): string {
    return this.props.id;
  }

  get name(): string {
    return this.props.name;
  }

  get subject(): string {
    return this.props.subject;
  }

  get html(): string {
    return this.props.html;
  }

  public toJSON(): EmailTemplateDTO {
    return {
      id: this.props.id,
      name: this.props.name,
      subject: this.props.subject,
      html: this.props.html,
      campaignCount: this.props.campaignCount,
      createdAt: this.props.createdAt.toISOString(),
      updatedAt: this.props.updatedAt.toISOString(),
    };
  }
}
