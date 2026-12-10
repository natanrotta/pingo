import { inject, injectable } from "tsyringe";
import { DI_TOKENS } from "@core/container/tokens";
import { OAUTH_CONSENT_PATH } from "@modules/oauth/constant/oauth";
import type { AuthorizationParams } from "@modules/oauth/application/dto/oauth.dto";
import type { AuthorizationRequestService } from "@modules/oauth/application/service/authorization-request.service";
import { ErrorCodes } from "@shared/error/error-codes";
import type { AppConfig } from "@shared/provider/app-config.interface";

/**
 * `GET /oauth/authorize`: where the browser goes next. A valid request goes to
 * the consent screen of the dashboard with the same parameters; a wrong one
 * goes to the consent screen with the error to show, never to an address the
 * request itself gave.
 */
@injectable()
export class StartAuthorizationUseCase {
  constructor(
    @inject(DI_TOKENS.AuthorizationRequestService)
    private readonly requests: AuthorizationRequestService,
    @inject(DI_TOKENS.AppConfig)
    private readonly config: AppConfig,
  ) {}

  async execute(params: AuthorizationParams): Promise<string> {
    const consent = new URL(OAUTH_CONSENT_PATH, this.config.FRONTEND_URL);
    const check = await this.requests.check(params);
    if (check.outcome !== "valid") {
      // Anyone registers a client with any address, so a link to here would
      // send a person from this origin to that address with no screen in
      // between. Only an answer the user gave goes back to the client.
      consent.searchParams.set(
        "error",
        check.outcome === "refused"
          ? check.code
          : ErrorCodes.OAUTH_REQUEST_INVALID,
      );
      return consent.toString();
    }
    for (const [name, value] of Object.entries(params)) {
      if (value !== undefined) consent.searchParams.set(name, value);
    }
    return consent.toString();
  }
}
