import { inject, injectable } from "tsyringe";
import type { EmailConnectionDTO } from "@pingo/shared-types";
import { DI_TOKENS } from "@core/container/tokens";
import type { IEmailConnectionsRepository } from "@modules/email-marketing/domain/repository/email-connections-repository.interface";

/** The account's connection, masked; `null` when it has none. */
@injectable()
export class GetEmailConnectionUseCase {
  constructor(
    @inject(DI_TOKENS.EmailConnectionsRepository)
    private readonly connections: IEmailConnectionsRepository,
  ) {}

  async execute(accountId: string): Promise<EmailConnectionDTO | null> {
    const connection = await this.connections.find(accountId);
    return connection?.toJSON() ?? null;
  }
}
