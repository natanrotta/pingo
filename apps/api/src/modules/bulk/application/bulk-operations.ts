import { inject, injectable } from "tsyringe";
import { DI_TOKENS } from "@core/container/tokens";
import {
  MAX_CONTACTS_PER_BATCH,
  type BulkOperationDTO,
  type ImportContactRowDTO,
  type ImportContactsResultDTO,
} from "@pingo/shared-types";
import { contactNotFound } from "@modules/contacts/application/service/contact-errors";
import type { BulkContactsDTO } from "@modules/contacts/application/dto/contact.dto";
import type { IContactsRepository } from "@modules/contacts/domain/repository/contacts-repository.interface";
import {
  planQueuedContacts,
  type ContactPlan,
} from "@modules/contacts/application/use-case/contacts/import-contacts.use-case";
import type {
  BulkDealsDTO,
  ImportDealsDTO,
} from "@modules/pipeline/application/dto/deal.dto";

export type Owner = { accountId: string } & (
  | { userId: string }
  | { agentId: string; aiActionId?: string }
  | { tokenId: string }
);
export type Command =
  | { type: "contacts"; input: BulkContactsDTO }
  | { type: "deals"; pipelineId: string; input: BulkDealsDTO }
  | {
      type: "template";
      kind: "contact" | "deal";
      action: "link" | "unlink";
      templateId: string;
      ids: string[];
      updatedAt?: string;
    }
  | { type: "importDeals"; pipelineId: string; stageId: string; ids: string[] }
  | {
      type: "importContacts";
      plan: ContactPlan;
      tags?: [string, string][];
      report: ImportContactsResultDTO;
    };

export function describe(
  command: Command,
): Pick<BulkOperationDTO, "kind" | "action" | "total"> {
  switch (command.type) {
    case "contacts":
      return {
        kind: "contact",
        action:
          command.input.action === "delete"
            ? "delete"
            : command.input.action === "addTag"
              ? "tag"
              : "untag",
        total: command.input.contactIds.length,
      };
    case "deals":
      return {
        kind: "deal",
        action: command.input.action,
        total: command.input.ids.length,
      };
    case "template":
      return {
        kind: command.kind,
        action: command.action,
        total: command.ids.length,
      };
    case "importDeals":
      return { kind: "deal", action: "import", total: command.ids.length };
    case "importContacts":
      return {
        kind: "contact",
        action: "import",
        total: command.plan.groups.length + command.plan.rejected.length,
      };
  }
}

/** A sample of what was refused: `count` records from `id` on. */
export interface BulkFailure {
  id: string;
  code: string;
  count: number;
}
export interface BulkStore {
  submit(owner: Owner, command: Command): Promise<BulkOperationDTO>;
  get(
    owner: Owner,
    id: string,
  ): Promise<BulkOperationDTO & { failures: BulkFailure[]; report?: unknown }>;
}
@injectable()
export class BulkOperations {
  constructor(
    @inject(DI_TOKENS.BulkStore) private readonly store: BulkStore,
    @inject(DI_TOKENS.ContactsRepository)
    private readonly contacts: IContactsRepository,
  ) {}
  submit(owner: Owner, command: Command) {
    return this.store.submit(owner, command);
  }
  get(owner: Owner, id: string) {
    return this.store.get(owner, id);
  }
  importContacts(owner: Owner, rows: ImportContactRowDTO[]) {
    return this.submit(owner, {
      type: "importContacts",
      plan: planQueuedContacts(rows),
      report: {
        created: 0,
        updated: 0,
        kept: [],
        ignoredTags: [],
        rejected: [],
      },
    });
  }
  async importDeals(owner: Owner, pipelineId: string, input: ImportDealsDTO) {
    const ids =
      "contactIds" in input
        ? input.contactIds
        : (
            await this.contacts.findAudience(
              owner.accountId,
              // An empty choice is no choice, not a filter nobody matches.
              {
                search: input.filter.search || undefined,
                tagIds: input.filter.tagIds?.length
                  ? input.filter.tagIds
                  : undefined,
                tagMatch: input.filter.tagMatch,
              },
              MAX_CONTACTS_PER_BATCH,
            )
          ).map((c) => c.id);
    if (!ids.length) throw contactNotFound();
    return this.submit(owner, {
      type: "importDeals",
      pipelineId,
      stageId: input.stageId,
      // Each deal goes to the top of the stage: the first one goes last, to
      // end up on top of the others.
      ids: [...ids].reverse(),
    });
  }
}
