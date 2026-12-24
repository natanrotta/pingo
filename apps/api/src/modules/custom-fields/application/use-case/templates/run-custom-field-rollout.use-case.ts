import { inject, injectable } from "tsyringe";
import { DI_TOKENS } from "@core/container/tokens";
import type {
  ICustomFieldTemplatesRepository,
  RolloutTurn,
} from "@modules/custom-fields/domain/repository/custom-field-templates-repository.interface";

/** Contacts, and deals, moved in one turn. */
export const ROLLOUT_TURN = 500;

/** One turn of a rollout, for its job. Late or repeated, it finds nothing. */
@injectable()
export class RunCustomFieldRolloutUseCase {
  constructor(
    @inject(DI_TOKENS.CustomFieldTemplatesRepository)
    private readonly templates: ICustomFieldTemplatesRepository,
  ) {}

  execute(accountId: string, id: string): Promise<RolloutTurn> {
    return this.templates.rolloutTurn(accountId, id, ROLLOUT_TURN);
  }
}
