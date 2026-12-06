import { randomUUID } from "node:crypto";
import { inject, injectable } from "tsyringe";
import {
  renderEmailTemplate,
  type EmailTestSendDTO,
} from "@pingo/shared-types";
import { DI_TOKENS } from "@core/container/tokens";
import {
  markInvalidOnRefusal,
  openConnection,
} from "@modules/email-marketing/application/service/connection-key";
import { emailTemplateNotFound } from "@modules/email-marketing/application/service/email-errors";
import type { IEmailCampaignProvider } from "@modules/email-marketing/domain/provider/email-campaign-provider.interface";
import type { IEmailConnectionsRepository } from "@modules/email-marketing/domain/repository/email-connections-repository.interface";
import type { IEmailTemplatesRepository } from "@modules/email-marketing/domain/repository/email-templates-repository.interface";
import type { IUserRepository } from "@modules/user/domain/repository/user-repository.interface";
import { NotFoundError } from "@shared/error";
import { ErrorCodes } from "@shared/error/error-codes";
import type { ILoggerProvider } from "@shared/provider/logger-provider.interface";

export interface SendTestEmailInput {
  accountId: string;
  userId: string;
  templateId: string;
}

/** The `utm_campaign` of a test's button. */
const TEST_CAMPAIGN = "teste";

/**
 * "Enviar teste para mim": the template, rendered for the signed-in user (as
 * the sample contact), goes to that user's own e-mail and nowhere else, so
 * the feature cannot send arbitrary mail. 409 without a connection.
 */
@injectable()
export class SendTestEmailTemplateUseCase {
  constructor(
    @inject(DI_TOKENS.EmailTemplatesRepository)
    private readonly templates: IEmailTemplatesRepository,
    @inject(DI_TOKENS.EmailConnectionsRepository)
    private readonly connections: IEmailConnectionsRepository,
    @inject(DI_TOKENS.UserRepository)
    private readonly users: IUserRepository,
    @inject(DI_TOKENS.EmailCampaignProvider)
    private readonly provider: IEmailCampaignProvider,
    @inject(DI_TOKENS.LoggerProvider)
    private readonly logger: ILoggerProvider,
  ) {}

  async execute({
    accountId,
    userId,
    templateId,
  }: SendTestEmailInput): Promise<EmailTestSendDTO> {
    const template = await this.templates.findById(accountId, templateId);
    if (!template) throw emailTemplateNotFound();
    const user = await this.users.findById(userId);
    if (!user || user.accountId !== accountId) {
      throw new NotFoundError(
        "User not found",
        undefined,
        ErrorCodes.USER_NOT_FOUND,
      );
    }
    const { connection, apiKey } = await openConnection(
      this.connections,
      accountId,
    );
    const rendered = renderEmailTemplate(
      template,
      { name: user.name, email: user.email },
      TEST_CAMPAIGN,
      // As the person sees it, with a link that leads nowhere: a test has no
      // recipient to unsubscribe.
      { unsubscribeUrl: "#" },
    );
    const { id } = await markInvalidOnRefusal(this.connections, accountId, () =>
      this.provider.send(apiKey, {
        fromName: connection.fromName,
        fromEmail: connection.fromEmail,
        to: user.email,
        replyTo: connection.replyTo,
        subject: `[Teste] ${rendered.subject}`,
        html: rendered.html,
        tags: { pingo_kind: "test", pingo_template: template.id },
        idempotencyKey: randomUUID(),
      }),
    );
    this.logger.info(
      { accountId, userId, entityId: template.id, providerEmailId: id },
      "E-mail template test sent",
    );
    return { to: user.email };
  }
}
