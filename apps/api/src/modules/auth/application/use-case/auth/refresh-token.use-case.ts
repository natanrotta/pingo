import { inject, injectable } from "tsyringe";
import { DI_TOKENS } from "@core/container/tokens";
import { SessionStore } from "../../../domain/repository/session-store";
import { IJwtProvider } from "@shared/provider";
import { RefreshTokenResult } from "../../dto/auth.dto";
import { UnauthorizedError } from "@shared/error";
import { ErrorCodes } from "@shared/error/error-codes";

/**
 * Refresh swap. Rotates the refresh token and mints a fresh access token for
 * the same user. The user is looked up by the at-rest hash of the raw token
 * from the cookie — plaintext tokens never hit a repository query.
 */
@injectable()
export class RefreshTokenUseCase {
  constructor(
    @inject(DI_TOKENS.SessionStore)
    private readonly sessions: SessionStore,

    @inject(DI_TOKENS.JwtProvider)
    private readonly jwtProvider: IJwtProvider,
  ) {}

  async execute(currentRefreshToken: string): Promise<RefreshTokenResult> {
    const currentHash = this.jwtProvider.hashRefreshToken(currentRefreshToken);
    const next = this.jwtProvider.issueRefreshCredential();
    const session = await this.sessions.rotate(
      currentHash,
      this.jwtProvider.hashRefreshToken(next.refreshToken),
      next.refreshTokenExpiresAt,
    );
    if (!session)
      throw new UnauthorizedError(
        "Invalid refresh token",
        undefined,
        ErrorCodes.AUTH_TOKEN_INVALID,
      );
    return {
      token: this.jwtProvider.sign(session),
      refreshToken: next.refreshToken,
    };
  }
}
