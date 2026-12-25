import type { DependencyContainer } from "tsyringe";
import { DI_TOKENS } from "@core/container/tokens";
import type { ICustomFieldErasureQueue } from "@modules/custom-fields/domain/provider/custom-field-erasure-queue.interface";
import type { ICustomFieldRolloutQueue } from "@modules/custom-fields/domain/provider/custom-field-rollout-queue.interface";
import type { ICustomFieldTemplatesRepository } from "@modules/custom-fields/domain/repository/custom-field-templates-repository.interface";
import type { IRecordCustomFieldsRepository } from "@modules/custom-fields/domain/repository/record-custom-fields-repository.interface";
import { JobCustomFieldErasureQueue } from "@modules/custom-fields/infrastructure/provider/job-custom-field-erasure-queue.provider";
import { JobCustomFieldRolloutQueue } from "@modules/custom-fields/infrastructure/provider/job-custom-field-rollout-queue.provider";
import { PrismaCustomFieldTemplatesRepository } from "@modules/custom-fields/infrastructure/repository/prisma-custom-field-templates.repository";
import { PrismaRecordCustomFieldsRepository } from "@modules/custom-fields/infrastructure/repository/prisma-record-custom-fields.repository";

/** DI wiring for the custom fields of contacts and deals. */
export function registerCustomFieldsModule(
  container: DependencyContainer,
): void {
  container.registerSingleton<ICustomFieldTemplatesRepository>(
    DI_TOKENS.CustomFieldTemplatesRepository,
    PrismaCustomFieldTemplatesRepository,
  );
  container.registerSingleton<IRecordCustomFieldsRepository>(
    DI_TOKENS.RecordCustomFieldsRepository,
    PrismaRecordCustomFieldsRepository,
  );
  container.registerSingleton<ICustomFieldRolloutQueue>(
    DI_TOKENS.CustomFieldRolloutQueue,
    JobCustomFieldRolloutQueue,
  );
  container.registerSingleton<ICustomFieldErasureQueue>(
    DI_TOKENS.CustomFieldErasureQueue,
    JobCustomFieldErasureQueue,
  );
}
