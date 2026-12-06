import { inject, injectable } from "tsyringe";
import { DI_TOKENS } from "@core/container/tokens";
import type { IEmailConnectionsRepository } from "@modules/email-marketing/domain/repository/email-connections-repository.interface";

/** Erases the connection and its key for good (a credential is not kept
 *  soft-deleted). Done twice, the second does nothing. */
@injectable()
export class DisconnectEmailConnectionUseCase {
  constructor(
    @inject(DI_TOKENS.EmailConnectionsRepository)
    private readonly connections: IEmailConnectionsRepository,
  ) {}

  async execute(accountId: string): Promise<void> {
    await this.connections.delete(accountId);
  }
}
