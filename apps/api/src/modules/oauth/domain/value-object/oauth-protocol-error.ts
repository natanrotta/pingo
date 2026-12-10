import { AppError } from "@shared/error";
import { ErrorCodes } from "@shared/error/error-codes";

/** The error names of RFC 6749 §5.2 and RFC 7591 §3.2.2 this server answers. */
export type OAuthErrorName =
  | "invalid_request"
  | "invalid_client"
  | "invalid_grant"
  | "invalid_target"
  | "unsupported_grant_type"
  | "invalid_redirect_uri"
  | "invalid_client_metadata";

/**
 * A refusal of the token or the registration endpoint. Those two speak OAuth's
 * own error body (`{ error, error_description }`), not the API's envelope: the
 * controller writes it from here.
 */
export class OAuthProtocolError extends AppError {
  constructor(
    public readonly error: OAuthErrorName,
    description: string,
  ) {
    super(
      description,
      error === "invalid_client" ? 401 : 400,
      ErrorCodes.OAUTH_REQUEST_INVALID,
    );
  }
}
