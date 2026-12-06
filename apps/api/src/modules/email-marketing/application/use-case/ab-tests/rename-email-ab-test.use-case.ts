import { inject, injectable } from "tsyringe";
import { DI_TOKENS } from "@core/container/tokens";
import { emailAbTestNotFound } from "@modules/email-marketing/application/service/email-errors";
import type { IEmailCampaignsRepository } from "@modules/email-marketing/domain/repository/email-campaigns-repository.interface";

/** Every variation carries the test's name: renaming changes them all. */
@injectable()
export class RenameEmailAbTestUseCase {
  constructor(
    @inject(DI_TOKENS.EmailCampaignsRepository)
    private readonly campaigns: IEmailCampaignsRepository,
  ) {}

  async execute(accountId: string, id: string, name: string): Promise<void> {
    const renamed = await this.campaigns.renameTest(accountId, id, name);
    if (renamed === 0) throw emailAbTestNotFound();
  }
}
