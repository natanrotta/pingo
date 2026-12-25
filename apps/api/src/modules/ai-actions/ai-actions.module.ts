import type { DependencyContainer } from "tsyringe";
import { DI_TOKENS } from "@core/container/tokens";
import type { IAgentQueueJobs } from "@modules/ai-actions/domain/provider/agent-queue-jobs.interface";
import type { IAgentWorksRepository } from "@modules/ai-actions/domain/repository/agent-works-repository.interface";
import type { IAgentsRepository } from "@modules/ai-actions/domain/repository/agents-repository.interface";
import type { INoticeSettingsRepository } from "@modules/ai-actions/domain/repository/notice-settings-repository.interface";
import type { IAiActionsRepository } from "@modules/ai-actions/domain/repository/ai-actions-repository.interface";
import { JobAgentQueueJobs } from "@modules/ai-actions/infrastructure/provider/job-agent-queue.provider";
import { PrismaAgentWorksRepository } from "@modules/ai-actions/infrastructure/repository/prisma-agent-works.repository";
import { PrismaAgentsRepository } from "@modules/ai-actions/infrastructure/repository/prisma-agents.repository";
import { PrismaNoticeSettingsRepository } from "@modules/ai-actions/infrastructure/repository/prisma-notice-settings.repository";
import { PrismaAiActionsRepository } from "@modules/ai-actions/infrastructure/repository/prisma-ai-actions.repository";

/** DI wiring of Ações da IA: the agents, and what they do and ask for. */
export function registerAiActionsModule(container: DependencyContainer): void {
  container.registerSingleton<IAgentsRepository>(
    DI_TOKENS.AgentsRepository,
    PrismaAgentsRepository,
  );
  container.registerSingleton<IAgentWorksRepository>(
    DI_TOKENS.AgentWorksRepository,
    PrismaAgentWorksRepository,
  );
  container.registerSingleton<IAgentQueueJobs>(
    DI_TOKENS.AgentQueueJobs,
    JobAgentQueueJobs,
  );
  container.registerSingleton<IAiActionsRepository>(
    DI_TOKENS.AiActionsRepository,
    PrismaAiActionsRepository,
  );
  container.registerSingleton<INoticeSettingsRepository>(
    DI_TOKENS.NoticeSettingsRepository,
    PrismaNoticeSettingsRepository,
  );
}
