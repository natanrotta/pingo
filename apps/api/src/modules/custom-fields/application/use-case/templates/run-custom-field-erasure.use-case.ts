import { inject, injectable } from "tsyringe";
import { DI_TOKENS } from "@core/container/tokens";
import type {
  ErasureTurn,
  ICustomFieldTemplatesRepository,
} from "@modules/custom-fields/domain/repository/custom-field-templates-repository.interface";

/** Answers, and links, of each kind of record erased in one turn. */
export const ERASURE_TURN = 1_000;

/** One turn of the erasure of a deleted template, for its job. Late or
 *  repeated, it finds nothing. */
@injectable()
export class RunCustomFieldErasureUseCase {
  constructor(
    @inject(DI_TOKENS.CustomFieldTemplatesRepository)
    private readonly templates: ICustomFieldTemplatesRepository,
  ) {}

  execute(accountId: string, id: string): Promise<ErasureTurn> {
    return this.templates.erasureTurn(accountId, id, ERASURE_TURN);
  }
}
