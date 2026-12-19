import { PrismaDealTransaction } from "./infrastructure/repository/deal-transaction";
import type { DependencyContainer } from "tsyringe";
import { DI_TOKENS } from "@core/container/tokens";
import { CrmEventRecorder } from "@modules/pipeline/application/service/crm-event-recorder";
import type { ICrmEventsRepository } from "@modules/pipeline/domain/repository/crm-events-repository.interface";
import type { IDealsRepository } from "@modules/pipeline/domain/repository/deals-repository.interface";
import type { ILostReasonsRepository } from "@modules/pipeline/domain/repository/lost-reasons-repository.interface";
import type { IPipelineGroupsRepository } from "@modules/pipeline/domain/repository/pipeline-groups-repository.interface";
import type { IPipelineStagesRepository } from "@modules/pipeline/domain/repository/pipeline-stages-repository.interface";
import type { IPipelineWebhooksRepository } from "@modules/pipeline/domain/repository/pipeline-webhooks-repository.interface";
import type { IPipelinesRepository } from "@modules/pipeline/domain/repository/pipelines-repository.interface";
import { CachedPipelineWebhooksRepository } from "@modules/pipeline/infrastructure/repository/cached-pipeline-webhooks.repository";
import { PrismaCrmEventsRepository } from "@modules/pipeline/infrastructure/repository/prisma-crm-events.repository";
import { PrismaDealsRepository } from "@modules/pipeline/infrastructure/repository/prisma-deals.repository";
import { PrismaLostReasonsRepository } from "@modules/pipeline/infrastructure/repository/prisma-lost-reasons.repository";
import { PrismaPipelineGroupsRepository } from "@modules/pipeline/infrastructure/repository/prisma-pipeline-groups.repository";
import { PrismaPipelineStagesRepository } from "@modules/pipeline/infrastructure/repository/prisma-pipeline-stages.repository";
import { PrismaPipelineWebhooksRepository } from "@modules/pipeline/infrastructure/repository/prisma-pipeline-webhooks.repository";
import { PrismaPipelinesRepository } from "@modules/pipeline/infrastructure/repository/prisma-pipelines.repository";

/** DI wiring for the pipelines of an account: groups, stages, deals, their
 *  history, lost reasons and inbound webhooks. The `PipelineWebhooksRepository`
 *  token resolves to the cache decorator, which injects the Prisma repository
 *  by its class token. */
export function registerPipelineModule(container: DependencyContainer): void {
  container.registerSingleton<IPipelineGroupsRepository>(
    DI_TOKENS.PipelineGroupsRepository,
    PrismaPipelineGroupsRepository,
  );
  container.registerSingleton<IPipelinesRepository>(
    DI_TOKENS.PipelinesRepository,
    PrismaPipelinesRepository,
  );
  container.registerSingleton<IPipelineStagesRepository>(
    DI_TOKENS.PipelineStagesRepository,
    PrismaPipelineStagesRepository,
  );
  container.registerSingleton<IDealsRepository>(
    DI_TOKENS.DealsRepository,
    PrismaDealsRepository,
  );
  container.registerSingleton<ICrmEventsRepository>(
    DI_TOKENS.CrmEventsRepository,
    PrismaCrmEventsRepository,
  );
  container.registerSingleton(DI_TOKENS.DealTransaction, PrismaDealTransaction);
  container.registerSingleton<CrmEventRecorder>(
    DI_TOKENS.CrmEventRecorder,
    CrmEventRecorder,
  );
  container.registerSingleton<ILostReasonsRepository>(
    DI_TOKENS.LostReasonsRepository,
    PrismaLostReasonsRepository,
  );
  container.registerSingleton(PrismaPipelineWebhooksRepository);
  container.registerSingleton<IPipelineWebhooksRepository>(
    DI_TOKENS.PipelineWebhooksRepository,
    CachedPipelineWebhooksRepository,
  );
}
