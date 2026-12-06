import type { DependencyContainer } from "tsyringe";
import { env } from "@core/config";
import { DI_TOKENS } from "@core/container/tokens";
import type { IEmailAudience } from "@modules/email-marketing/domain/provider/email-audience.interface";
import type { IEmailCampaignProvider } from "@modules/email-marketing/domain/provider/email-campaign-provider.interface";
import type { IEmailCampaignsRepository } from "@modules/email-marketing/domain/repository/email-campaigns-repository.interface";
import type { IEmailConnectionsRepository } from "@modules/email-marketing/domain/repository/email-connections-repository.interface";
import type { IEmailSuppressionsRepository } from "@modules/email-marketing/domain/repository/email-suppressions-repository.interface";
import type { IEmailSendsRepository } from "@modules/email-marketing/domain/repository/email-sends-repository.interface";
import type { IEmailTemplatesRepository } from "@modules/email-marketing/domain/repository/email-templates-repository.interface";
import type { IEmailUnsubscribeLinks } from "@modules/email-marketing/domain/provider/email-unsubscribe-links.interface";
import type { IEmailWebhookEndpoint } from "@modules/email-marketing/domain/provider/email-webhook-endpoint.interface";
import type { IEmailSendQueue } from "@modules/email-marketing/domain/provider/email-send-queue.interface";
import type { IEmailWebhookEventsRepository } from "@modules/email-marketing/domain/repository/email-webhook-events-repository.interface";
import { ContactsEmailAudience } from "@modules/email-marketing/infrastructure/provider/contacts-email-audience.provider";
import { HmacUnsubscribeLinks } from "@modules/email-marketing/infrastructure/provider/hmac-unsubscribe-links.provider";
import { JobEmailSendQueue } from "@modules/email-marketing/infrastructure/provider/job-email-send-queue.provider";
import { MillionSendEmailProvider } from "@modules/email-marketing/infrastructure/provider/millionsend-email.provider";
import { PublicEmailWebhookEndpoint } from "@modules/email-marketing/infrastructure/provider/public-email-webhook-endpoint.provider";
import { PrismaEmailCampaignsRepository } from "@modules/email-marketing/infrastructure/repository/prisma-email-campaigns.repository";
import { PrismaEmailConnectionsRepository } from "@modules/email-marketing/infrastructure/repository/prisma-email-connections.repository";
import { PrismaEmailSuppressionsRepository } from "@modules/email-marketing/infrastructure/repository/prisma-email-suppressions.repository";
import { PrismaEmailSendsRepository } from "@modules/email-marketing/infrastructure/repository/prisma-email-sends.repository";
import { PrismaEmailTemplatesRepository } from "@modules/email-marketing/infrastructure/repository/prisma-email-templates.repository";
import { PrismaEmailWebhookEventsRepository } from "@modules/email-marketing/infrastructure/repository/prisma-email-webhook-events.repository";

/** DI wiring for the account's MillionSend connection, its templates and
 *  campaigns, and the jobs that send them. */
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
  container.registerSingleton<IEmailCampaignsRepository>(
    DI_TOKENS.EmailCampaignsRepository,
    PrismaEmailCampaignsRepository,
  );
  container.registerSingleton<IEmailSendsRepository>(
    DI_TOKENS.EmailSendsRepository,
    PrismaEmailSendsRepository,
  );
  container.registerSingleton<IEmailSuppressionsRepository>(
    DI_TOKENS.EmailSuppressionsRepository,
    PrismaEmailSuppressionsRepository,
  );
  container.registerSingleton<IEmailWebhookEventsRepository>(
    DI_TOKENS.EmailWebhookEventsRepository,
    PrismaEmailWebhookEventsRepository,
  );
  // MillionSend reaches only a public https address: none locally (unless
  // API_PUBLIC_URL is a tunnel), and then nothing is registered.
  container.register<IEmailWebhookEndpoint>(DI_TOKENS.EmailWebhookEndpoint, {
    useValue: new PublicEmailWebhookEndpoint(env.API_PUBLIC_URL),
  });
  container.registerSingleton<IEmailSendQueue>(
    DI_TOKENS.EmailSendQueue,
    JobEmailSendQueue,
  );
  container.registerSingleton<IEmailAudience>(
    DI_TOKENS.EmailAudience,
    ContactsEmailAudience,
  );
  // Signed with a key derived from MESSAGE_ENCRYPTION_KEY: no new env. A
  // localhost or http base is usable only locally (the env refuses it
  // elsewhere; the send job checks again).
  container.register<IEmailUnsubscribeLinks>(DI_TOKENS.EmailUnsubscribeLinks, {
    useValue: new HmacUnsubscribeLinks(
      [env.MESSAGE_ENCRYPTION_KEY],
      env.API_PUBLIC_URL,
      {
        allowLocalBase: ["local", "test"].includes(env.NODE_ENV),
      },
    ),
  });
}
