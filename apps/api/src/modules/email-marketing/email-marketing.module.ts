import type { DependencyContainer } from "tsyringe";
import { DI_TOKENS } from "@core/container/tokens";
import type { IEmailCampaignProvider } from "@modules/email-marketing/domain/provider/email-campaign-provider.interface";
import type { IEmailConnectionsRepository } from "@modules/email-marketing/domain/repository/email-connections-repository.interface";
import type { IEmailTemplatesRepository } from "@modules/email-marketing/domain/repository/email-templates-repository.interface";
import { MillionSendEmailProvider } from "@modules/email-marketing/infrastructure/provider/millionsend-email.provider";
import { PrismaEmailConnectionsRepository } from "@modules/email-marketing/infrastructure/repository/prisma-email-connections.repository";
import { PrismaEmailTemplatesRepository } from "@modules/email-marketing/infrastructure/repository/prisma-email-templates.repository";

/** DI wiring for the account's MillionSend connection and its templates. */
export function registerEmailMarketingModule(
  container: DependencyContainer,
): void {
  container.registerSingleton<IEmailConnectionsRepository>(
    DI_TOKENS.EmailConnectionsRepository,
    PrismaEmailConnectionsRepository,
  );
  container.registerSingleton<IEmailTemplatesRepository>(
    DI_TOKENS.EmailTemplatesRepository,
    PrismaEmailTemplatesRepository,
  );
  container.registerSingleton<IEmailCampaignProvider>(
    DI_TOKENS.EmailCampaignProvider,
    MillionSendEmailProvider,
  );
}
