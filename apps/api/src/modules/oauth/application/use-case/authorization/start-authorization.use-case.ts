import { inject, injectable } from "tsyringe";
import { DI_TOKENS } from "@core/container/tokens";
import { OAUTH_CONSENT_PATH } from "@modules/oauth/constant/oauth";
import type { AuthorizationParams } from "@modules/oauth/application/dto/oauth.dto";
import type { AuthorizationRequestService } from "@modules/oauth/application/service/authorization-request.service";
import type { AppConfig } from "@shared/provider/app-config.interface";

/**
 * `GET /oauth/authorize`: where the browser goes next. A valid request goes to
 * the consent screen of the dashboard with the same parameters; a wrong one
 * from a known client goes back to that client with the error; anything else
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
    if (check.outcome === "rejected") {
      return this.requests.redirectBack(check.redirectUri, check.state, {
        error: check.error,
        error_description: check.description,
      });
    }
    if (check.outcome === "refused") {
      consent.searchParams.set("error", check.code);
      return consent.toString();
    }
    for (const [name, value] of Object.entries(params)) {
      if (value !== undefined) consent.searchParams.set(name, value);
    }
    return consent.toString();
  }
}
