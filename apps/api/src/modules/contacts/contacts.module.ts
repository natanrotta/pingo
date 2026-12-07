import type { DependencyContainer } from "tsyringe";
import { DI_TOKENS } from "@core/container/tokens";
import type { IContactsRepository } from "@modules/contacts/domain/repository/contacts-repository.interface";
import type { IContactImportQueue } from "@modules/contacts/domain/provider/contact-import-queue.interface";
import type { IContactImportsRepository } from "@modules/contacts/domain/repository/contact-imports-repository.interface";
import type { ITagsRepository } from "@modules/contacts/domain/repository/tags-repository.interface";
import { JobContactImportQueue } from "@modules/contacts/infrastructure/provider/job-contact-import-queue.provider";
import { PrismaContactImportsRepository } from "@modules/contacts/infrastructure/repository/prisma-contact-imports.repository";
import { PrismaContactsRepository } from "@modules/contacts/infrastructure/repository/prisma-contacts.repository";
import { PrismaTagsRepository } from "@modules/contacts/infrastructure/repository/prisma-tags.repository";

/** DI wiring for the contacts of an account, their tags and their imports. */
export function registerContactsModule(container: DependencyContainer): void {
  container.registerSingleton<IContactsRepository>(
    DI_TOKENS.ContactsRepository,
    PrismaContactsRepository,
  );
  container.registerSingleton<ITagsRepository>(
    DI_TOKENS.TagsRepository,
    PrismaTagsRepository,
  );
  container.registerSingleton<IContactImportsRepository>(
    DI_TOKENS.ContactImportsRepository,
    PrismaContactImportsRepository,
  );
  container.registerSingleton<IContactImportQueue>(
    DI_TOKENS.ContactImportQueue,
    JobContactImportQueue,
  );
}
