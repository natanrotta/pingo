import {platform} from "@/modules/platform/infrastructure/modules"
import {team} from "@/modules/team/infrastructure/team"
import type { AuthRepository } from "@/modules/auth/domain/repositories/AuthRepository";
import type { DeviceRepository } from "@/modules/devices/domain/repositories/DeviceRepository";
import type { AccountRepository } from "@/modules/account/domain/repositories/AccountRepository";
import type { ConversationRepository } from "@/modules/conversations/domain/repositories/ConversationRepository";
import type { ScheduledMessageRepository } from "@/modules/conversations/domain/repositories/ScheduledMessageRepository";
import type { OfficialRepository } from "@/modules/official/domain/repositories/OfficialRepository";
import type { TemplateRepository } from "@/modules/templates/domain/repositories/TemplateRepository";
import type { MessagingRepository } from "@/modules/messaging/domain/repositories/MessagingRepository";
import type { InstagramRepository } from "@/modules/instagram/domain/repositories/InstagramRepository";
import type { ContactRepository } from "@/modules/contacts/domain/repositories/ContactRepository";
import type { TagRepository } from "@/modules/contacts/domain/repositories/TagRepository";
import type { ContactImportRepository } from "@/modules/contacts/domain/repositories/ContactImportRepository";
import type { EmailCampaignRepository } from "@/modules/email-marketing/domain/repositories/EmailCampaignRepository";
import type { EmailConnectionRepository } from "@/modules/email-marketing/domain/repositories/EmailConnectionRepository";
import type { EmailTemplateRepository } from "@/modules/email-marketing/domain/repositories/EmailTemplateRepository";
import type { CustomFieldRepository } from "@/modules/custom-fields/domain/repositories/CustomFieldRepository";
import type { PipelineRepository } from "@/modules/pipeline/domain/repositories/PipelineRepository";
import type { AccountWebhookRepository } from "@/modules/webhooks/domain/repositories/AccountWebhookRepository";
import type { AgentRepository } from "@/modules/ai-actions/domain/repositories/AgentRepository";
import type { AiActionRepository } from "@/modules/ai-actions/domain/repositories/AiActionRepository";
import type { AiNoticeRepository } from "@/modules/ai-actions/domain/repositories/AiNoticeRepository";

import { HttpAuthRepository } from "@/modules/auth/infrastructure/repositories/HttpAuthRepository";
import { HttpDeviceRepository } from "@/modules/devices/infrastructure/repositories/HttpDeviceRepository";
import { HttpAccountRepository } from "@/modules/account/infrastructure/repositories/HttpAccountRepository";
import { HttpConversationRepository } from "@/modules/conversations/infrastructure/repositories/HttpConversationRepository";
import { HttpScheduledMessageRepository } from "@/modules/conversations/infrastructure/repositories/HttpScheduledMessageRepository";
import { HttpOfficialRepository } from "@/modules/official/infrastructure/repositories/HttpOfficialRepository";
import { HttpTemplateRepository } from "@/modules/templates/infrastructure/repositories/HttpTemplateRepository";
import { HttpMessagingRepository } from "@/modules/messaging/infrastructure/repositories/HttpMessagingRepository";
import { HttpInstagramRepository } from "@/modules/instagram/infrastructure/repositories/HttpInstagramRepository";
import { HttpContactRepository } from "@/modules/contacts/infrastructure/repositories/HttpContactRepository";
import { HttpTagRepository } from "@/modules/contacts/infrastructure/repositories/HttpTagRepository";
import { HttpContactImportRepository } from "@/modules/contacts/infrastructure/repositories/HttpContactImportRepository";
import { HttpEmailCampaignRepository } from "@/modules/email-marketing/infrastructure/repositories/HttpEmailCampaignRepository";
import { HttpEmailConnectionRepository } from "@/modules/email-marketing/infrastructure/repositories/HttpEmailConnectionRepository";
import { HttpEmailTemplateRepository } from "@/modules/email-marketing/infrastructure/repositories/HttpEmailTemplateRepository";
import { HttpCustomFieldRepository } from "@/modules/custom-fields/infrastructure/repositories/HttpCustomFieldRepository";
import { HttpPipelineRepository } from "@/modules/pipeline/infrastructure/repositories/HttpPipelineRepository";
import { HttpAccountWebhookRepository } from "@/modules/webhooks/infrastructure/repositories/HttpAccountWebhookRepository";
import { HttpAgentRepository } from "@/modules/ai-actions/infrastructure/repositories/HttpAgentRepository";
import { HttpAiActionRepository } from "@/modules/ai-actions/infrastructure/repositories/HttpAiActionRepository";
import { HttpAiNoticeRepository } from "@/modules/ai-actions/infrastructure/repositories/HttpAiNoticeRepository";

export const repositories = {
 platform,
 team,
  auth: new HttpAuthRepository() as AuthRepository,
  devices: new HttpDeviceRepository() as DeviceRepository,
  account: new HttpAccountRepository() as AccountRepository,
  conversations: new HttpConversationRepository() as ConversationRepository,
  scheduledMessages:
    new HttpScheduledMessageRepository() as ScheduledMessageRepository,
  official: new HttpOfficialRepository() as OfficialRepository,
  templates: new HttpTemplateRepository() as TemplateRepository,
  messaging: new HttpMessagingRepository() as MessagingRepository,
  instagram: new HttpInstagramRepository() as InstagramRepository,
  contacts: new HttpContactRepository() as ContactRepository,
  tags: new HttpTagRepository() as TagRepository,
  contactImports: new HttpContactImportRepository() as ContactImportRepository,
  emailConnection: new HttpEmailConnectionRepository() as EmailConnectionRepository,
  emailTemplates: new HttpEmailTemplateRepository() as EmailTemplateRepository,
  emailCampaigns: new HttpEmailCampaignRepository() as EmailCampaignRepository,
  customFields: new HttpCustomFieldRepository() as CustomFieldRepository,
  pipeline: new HttpPipelineRepository() as PipelineRepository,
  accountWebhooks:
    new HttpAccountWebhookRepository() as AccountWebhookRepository,
  agents: new HttpAgentRepository() as AgentRepository,
  aiActions: new HttpAiActionRepository() as AiActionRepository,
  aiNotices: new HttpAiNoticeRepository() as AiNoticeRepository,
} as const;
