import { TooManyRequestsError } from "@shared/error";
import { container } from "tsyringe";
import { DI_TOKENS } from "@core/container/tokens";
import { runOrAskAgain, type JobWorkers } from "@core/provider/queue";
import { RunContactImportUseCase } from "@modules/contacts/application/use-case/imports";
import type { IContactImportQueue } from "@modules/contacts/domain/provider/contact-import-queue.interface";
import type { IContactImportsRepository } from "@modules/contacts/domain/repository/contact-imports-repository.interface";
import {
  CONTACT_IMPORT_QUEUE,
  type ContactImportJob,
} from "@modules/contacts/infrastructure/provider/job-contact-import-queue.provider";
import { ErrorCodes } from "@shared/error/error-codes";
import type { ILoggerProvider } from "@shared/provider/logger-provider.interface";

/** Imports read at once in each process. */
export const IMPORT_CONCURRENCY = 2;

/** Turns of an import that may fail in a row before it ends FAILED: an error
 *  that comes back every time would otherwise hold the account's one slot. */
export const IMPORT_MAX_FAILURES = 5;

/**
 * The imports of contacts: `contact-import` reads a turn of an import's lines
 * and asks for the next turn while lines are left. A turn that fails asks for
 * it again a minute later (from where it stopped), up to
 * `IMPORT_MAX_FAILURES` in a row, then the import ends FAILED. When the
 * process starts, the imports left PROCESSING are asked for once (a job
 * already waiting stays as it is). The files uploaded and never started are
 * dropped by the daily tasks (`core/service/background/daily.ts`).
 */
export async function startContactImportJobs(
  workers: JobWorkers,
  logger: Pick<ILoggerProvider, "error">,
): Promise<void> {
  const queue = container.resolve<IContactImportQueue>(
    DI_TOKENS.ContactImportQueue,
  );
  const imports = container.resolve<IContactImportsRepository>(
    DI_TOKENS.ContactImportsRepository,
  );
  await workers.work<ContactImportJob>(
    CONTACT_IMPORT_QUEUE,
    { concurrency: IMPORT_CONCURRENCY },
    ({ accountId, importId, failures = 0 }) =>
      runOrAskAgain(
        async () => {
          const more = await container
            .resolve(RunContactImportUseCase)
            .execute({ accountId, id: importId })
            .catch(async (error) => {
              if (!(error instanceof TooManyRequestsError)) throw error;
              await queue.run(
                accountId,
                importId,
                new Date(Date.now() + 5000),
                failures,
              );
              return false;
            });
          if (more) await queue.run(accountId, importId);
        },
        async (runAt) => {
          if (failures + 1 >= IMPORT_MAX_FAILURES) {
            await imports.finish(accountId, importId, {
              status: "FAILED",
              errorCode: ErrorCodes.INTERNAL_ERROR,
            });
            return;
          }
          await queue.run(accountId, importId, runAt, failures + 1);
        },
        (error) =>
          logger.error(
            {
              job: CONTACT_IMPORT_QUEUE,
              importId,
              failures: failures + 1,
              error: error instanceof Error ? error.name : "unknown",
            },
            "a turn of an import of contacts failed",
          ),
      ),
  );
  const processing = await imports.processingInternal();
  for (const { accountId, id } of processing) await queue.run(accountId, id);
}
