import { randomUUID } from "node:crypto";
import {
  EmailTemplate,
  type EmailTemplateProps,
} from "@modules/email-marketing/domain/entity/email-template.entity";
import type {
  EmailTemplateData,
  IEmailTemplatesRepository,
} from "@modules/email-marketing/domain/repository/email-templates-repository.interface";

interface Row extends EmailTemplateProps {
  deletedAt: Date | null;
}

/** A template as a campaign reads it: deleted ones too. */
export interface TemplateLookup {
  findAnyInternal(id: string): { name: string; deleted: boolean } | null;
}

/** In-memory templates for specs; a deleted one is never read. */
export class InMemoryEmailTemplatesRepository
  implements IEmailTemplatesRepository, TemplateLookup
{
  readonly rows = new Map<string, Row>();
  private clock = Date.parse("2026-01-01T12:00:00Z");

  private tick(): Date {
    this.clock += 1000;
    return new Date(this.clock);
  }

  seed(overrides: Partial<Row> = {}): EmailTemplate {
    const now = this.tick();
    const row: Row = {
      id: randomUUID(),
      accountId: "account-1",
      name: `Template ${this.rows.size + 1}`,
      subject: "Oi {{primeiro_nome}}",
      preheader: null,
      ctaUrl: "https://cuidda.digital",
      html: '<p>Oi {{nome}}</p><a href="{{cta_url}}">Ir</a>',
      campaignCount: 0,
      createdAt: now,
      updatedAt: now,
      deletedAt: null,
      ...overrides,
    };
    this.rows.set(row.id, row);
    return new EmailTemplate(row);
  }

  findAnyInternal(id: string): { name: string; deleted: boolean } | null {
    const row = this.rows.get(id);
    return row ? { name: row.name, deleted: row.deletedAt !== null } : null;
  }

  private live(accountId: string, id: string): Row | null {
    const row = this.rows.get(id);
    return row && row.accountId === accountId && !row.deletedAt ? row : null;
  }

  async list(accountId: string): Promise<EmailTemplate[]> {
    return [...this.rows.values()]
      .filter((row) => row.accountId === accountId && !row.deletedAt)
      .sort((a, b) => b.updatedAt.getTime() - a.updatedAt.getTime())
      .map((row) => new EmailTemplate(row));
  }

  async findById(accountId: string, id: string): Promise<EmailTemplate | null> {
    const row = this.live(accountId, id);
    return row ? new EmailTemplate(row) : null;
  }

  async create(
    accountId: string,
    data: EmailTemplateData,
  ): Promise<EmailTemplate> {
    return this.seed({ accountId, ...data });
  }

  async update(
    accountId: string,
    id: string,
    changes: Partial<EmailTemplateData>,
  ): Promise<EmailTemplate | null> {
    const row = this.live(accountId, id);
    if (!row) return null;
    const defined = Object.fromEntries(
      Object.entries(changes).filter(([, value]) => value !== undefined),
    );
    Object.assign(row, defined, { updatedAt: this.tick() });
    return new EmailTemplate(row);
  }

  async softDelete(accountId: string, id: string): Promise<boolean> {
    const row = this.live(accountId, id);
    if (!row) return false;
    row.deletedAt = new Date();
    return true;
  }
}
