import type { DependencyContainer } from "tsyringe";
import { DI_TOKENS } from "@core/container/tokens";
import type { IDealsRepository } from "@modules/pipeline/domain/repository/deals-repository.interface";
import type { ILostReasonsRepository } from "@modules/pipeline/domain/repository/lost-reasons-repository.interface";
import type { IPipelineGroupsRepository } from "@modules/pipeline/domain/repository/pipeline-groups-repository.interface";
import type { IPipelineStagesRepository } from "@modules/pipeline/domain/repository/pipeline-stages-repository.interface";
import type { IPipelinesRepository } from "@modules/pipeline/domain/repository/pipelines-repository.interface";
import { PrismaDealsRepository } from "@modules/pipeline/infrastructure/repository/prisma-deals.repository";
import { PrismaLostReasonsRepository } from "@modules/pipeline/infrastructure/repository/prisma-lost-reasons.repository";
import { PrismaPipelineGroupsRepository } from "@modules/pipeline/infrastructure/repository/prisma-pipeline-groups.repository";
import { PrismaPipelineStagesRepository } from "@modules/pipeline/infrastructure/repository/prisma-pipeline-stages.repository";
import { PrismaPipelinesRepository } from "@modules/pipeline/infrastructure/repository/prisma-pipelines.repository";

/** DI wiring for the pipelines of an account: groups, stages, deals and lost reasons. */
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
  container.registerSingleton<ILostReasonsRepository>(
    DI_TOKENS.LostReasonsRepository,
    PrismaLostReasonsRepository,
  );
}
