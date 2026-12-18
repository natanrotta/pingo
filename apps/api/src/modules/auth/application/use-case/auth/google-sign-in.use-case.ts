import { randomUUID } from "node:crypto";
import { inject, injectable } from "tsyringe";
import { DI_TOKENS } from "@core/container/tokens";
import { OAuth2Client } from "google-auth-library";
import { IUserRepository } from "@modules/user/domain/repository/user-repository.interface";
import { IJwtProvider } from "@shared/provider";
import { GoogleSignInDTO, GoogleSignInResult } from "../../dto/auth.dto";
import { UnauthorizedError } from "@shared/error";
import { ErrorCodes } from "@shared/error/error-codes";
import { DEFAULT_LOCALE } from "@shared/constant/defaults";
import type { User } from "@modules/user/domain/entity/user.entity";
import { AuthProfileBuilder } from "@modules/auth/application/service/auth-profile.builder";

/**
 * Google ID-token sign-in — single-user boilerplate. Find-or-create the user
 * and mint a full session either way. The `kind` discriminator lets the FE
 * pick the right post-auth route (existing → sign-in, new → sign-up).
 */
@injectable()
export class GoogleSignInUseCase {
  private readonly googleClient: OAuth2Client;
  private readonly googleClientId: string;

  constructor(
    @inject(DI_TOKENS.UserRepository)
    private readonly userRepository: IUserRepository,

    @inject(DI_TOKENS.JwtProvider)
    private readonly jwtProvider: IJwtProvider,

    @inject(DI_TOKENS.AuthProfileBuilder)
    private readonly profileBuilder: AuthProfileBuilder,

    @inject(DI_TOKENS.GoogleClientId)
    googleClientId: string,
  ) {
    this.googleClientId = googleClientId;
    this.googleClient = new OAuth2Client(googleClientId);
  }

  async execute(data: GoogleSignInDTO): Promise<GoogleSignInResult> {
    const payload = await this.verifyGoogleToken(data.credential);

    const googleId = payload.sub!;
    const email = payload.email!;
    const userName = (payload.name ?? email.split("@")[0]) as string;

    // 1. Returning user matched by googleId.
    let user = await this.userRepository.findByGoogleId(googleId);
    if (user) return this.issueSession(user, "sign-in");

    // 2. Existing user by e-mail — link Google account, then sign in.
    user = await this.userRepository.findByEmail(email);
    if (user) {
      const linked = await this.userRepository.linkGoogleId(user.id, googleId);
      return this.issueSession(linked, "sign-in");
    }

    // 3. New user — create the user row atomically.
    return this.createNewGoogleUser({
      googleId,
      email,
      name: userName,
      language: data.language,
      invitation: data.invitation,
    });
  }

  private async verifyGoogleToken(credential: string) {
    try {
      const ticket = await this.googleClient.verifyIdToken({
        idToken: credential,
        audience: this.googleClientId,
      });

      const payload = ticket.getPayload();

      if (!payload?.email || !payload.email_verified || !payload.sub) {
        throw new UnauthorizedError(
          "Invalid Google token",
          undefined,
          ErrorCodes.AUTH_GOOGLE_TOKEN_INVALID,
        );
      }

      return payload;
    } catch {
      throw new UnauthorizedError(
        "Invalid Google credential",
        undefined,
        ErrorCodes.AUTH_GOOGLE_TOKEN_INVALID,
      );
    }
  }

  private async issueSession(
    user: User,
    kind: "sign-in" | "sign-up",
  ): Promise<GoogleSignInResult> {
    if (!user.isActive) {
      throw new UnauthorizedError(
        "Account is not active",
        undefined,
        ErrorCodes.AUTH_INVALID_CREDENTIALS,
      );
    }

    const sessionId = randomUUID();
    const { token, refreshToken, tokenExpiresAt, refreshTokenExpiresAt } =
      this.jwtProvider.generateTokenPair({
        sessionId,
        userId: user.id,
        tokenVersion: user.tokenVersion,
      });

    await this.userRepository.setTokenData(user.id, {
      sessionId,
      tokenVersion: user.tokenVersion,
      tokenExpiresAt,
      refreshTokenHash: this.jwtProvider.hashRefreshToken(refreshToken),
      refreshTokenExpiresAt,
    });

    return {
      kind,
      user: this.profileBuilder.buildProfile(user),
      token,
      refreshToken,
    };
  }

  private async createNewGoogleUser(data: {
    googleId: string;
    email: string;
    name: string;
    language?: string;
    invitation?: string;
  }): Promise<GoogleSignInResult> {
    const { refreshToken, tokenExpiresAt, refreshTokenExpiresAt } =
      this.jwtProvider.issueRefreshCredential();

    const persistedLanguage = data.language ?? DEFAULT_LOCALE;

    const sessionId = randomUUID();
    const result = await this.userRepository.signUpTransaction({
      sessionId,
      invitation: data.invitation,
      name: data.name,
      email: data.email,
      googleId: data.googleId,
      status: "ACTIVE",
      // Google vouches for the address — skip the PIN-confirmation step.
      emailVerified: true,
      tokenExpiresAt,
      refreshTokenHash: this.jwtProvider.hashRefreshToken(refreshToken),
      refreshTokenExpiresAt,
      language: persistedLanguage,
    });

    const token = this.jwtProvider.sign({
      sessionId,
      userId: result.user.id,
      tokenVersion: result.user.tokenVersion,
    });

    return {
      kind: "sign-up",
      user: this.profileBuilder.buildProfile(result.user),
      token,
      refreshToken,
    };
  }
}
