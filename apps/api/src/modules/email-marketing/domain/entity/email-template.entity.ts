import type { EmailTemplateDTO } from "@pingo/shared-types";

export interface EmailTemplateProps {
  id: string;
  accountId: string;
  name: string;
  subject: string;
  preheader: string | null;
  ctaUrl: string;
  html: string;
  /** Campaigns made with it. */
  campaignCount: number;
  createdAt: Date;
  updatedAt: Date;
}

/** An HTML e-mail of the account, with a button to its site. */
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

  get preheader(): string | null {
    return this.props.preheader;
  }

  get ctaUrl(): string {
    return this.props.ctaUrl;
  }

  get html(): string {
    return this.props.html;
  }

  public toJSON(): EmailTemplateDTO {
    return {
      id: this.props.id,
      name: this.props.name,
      subject: this.props.subject,
      preheader: this.props.preheader,
      ctaUrl: this.props.ctaUrl,
      html: this.props.html,
      campaignCount: this.props.campaignCount,
      createdAt: this.props.createdAt.toISOString(),
      updatedAt: this.props.updatedAt.toISOString(),
    };
  }
}
