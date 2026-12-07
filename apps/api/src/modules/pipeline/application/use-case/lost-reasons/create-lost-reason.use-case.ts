import { inject, injectable } from "tsyringe";
import { DI_TOKENS } from "@core/container/tokens";
import type { LostReasonDTO } from "@pingo/shared-types";
import type { CreateLostReasonDTO } from "@modules/pipeline/application/dto/lost-reason.dto";
import type { ILostReasonsRepository } from "@modules/pipeline/domain/repository/lost-reasons-repository.interface";

export interface CreateLostReasonInput extends CreateLostReasonDTO {
  accountId: string;
}

/** A new reason of the account; one with the same label, any case, is
 *  answered instead of a second one (`created: false`). */
@injectable()
export class CreateLostReasonUseCase {
  constructor(
    @inject(DI_TOKENS.LostReasonsRepository)
    private readonly reasons: ILostReasonsRepository,
  ) {}

  async execute({ accountId, label }: CreateLostReasonInput): Promise<{
    reason: LostReasonDTO;
    created: boolean;
  }> {
    const { reason, created } = await this.reasons.findOrCreate(
      accountId,
      label,
    );
    return { reason: reason.toJSON(), created };
  }
}
