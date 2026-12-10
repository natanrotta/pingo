import { inject, injectable } from "tsyringe";
import { DI_TOKENS } from "@core/container/tokens";
import type { IOAuthGrantsRepository } from "@modules/oauth/domain/repository/oauth-grants-repository.interface";
import { NotFoundError } from "@shared/error";
import { ErrorCodes } from "@shared/error/error-codes";
import type { ILoggerProvider } from "@shared/provider/logger-provider.interface";

export interface RevokeGrantInput {
  accountId: string;
  userId: string;
  grantId: string;
}

/** Revokes an authorization. Its access and refresh tokens are deleted with
 *  it, and no token is cached anywhere, so the next request is refused. */
@injectable()
export class RevokeGrantUseCase {
  constructor(
    @inject(DI_TOKENS.OAuthGrantsRepository)
    private readonly grants: IOAuthGrantsRepository,
    @inject(DI_TOKENS.LoggerProvider)
    private readonly logger: ILoggerProvider,
  ) {}

  async execute({
    accountId,
    userId,
    grantId,
  }: RevokeGrantInput): Promise<void> {
    if (!(await this.grants.revoke(accountId, grantId))) {
      throw new NotFoundError(
        "Authorization not found",
        undefined,
        ErrorCodes.OAUTH_GRANT_NOT_FOUND,
      );
    }
    this.logger.info({ accountId, userId, grantId }, "oauth grant revoked");
  }
}
