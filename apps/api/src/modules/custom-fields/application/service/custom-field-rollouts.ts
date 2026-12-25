import { inject, injectable } from "tsyringe";
import { DI_TOKENS } from "@core/container/tokens";
import type { ICustomFieldRolloutQueue } from "@modules/custom-fields/domain/provider/custom-field-rollout-queue.interface";
import type { ICustomFieldTemplatesRepository } from "@modules/custom-fields/domain/repository/custom-field-templates-repository.interface";
import type { ILoggerProvider } from "@shared/provider/logger-provider.interface";

/** Asks for the job of a rollout already written. */
@injectable()
export class CustomFieldRollouts {
  constructor(
    @inject(DI_TOKENS.CustomFieldRolloutQueue)
    private readonly queue: ICustomFieldRolloutQueue,
    @inject(DI_TOKENS.CustomFieldTemplatesRepository)
    private readonly templates: ICustomFieldTemplatesRepository,
    @inject(DI_TOKENS.LoggerProvider)
    private readonly logger: ILoggerProvider,
  ) {}

  /** What the user saved is saved: a job that could not be asked for leaves
   *  the rollout as failed, which the screen shows with a way to try again. */
  async ask(accountId: string, templateId: string): Promise<void> {
    try {
      await this.queue.run(accountId, templateId);
    } catch (error) {
      this.logger.error(
        {
          service: "custom-field-rollout",
          templateId,
          error: error instanceof Error ? error.name : "unknown",
        },
        "the rollout was not asked for",
      );
      await this.templates.failRollout(accountId, templateId);
    }
  }
}
