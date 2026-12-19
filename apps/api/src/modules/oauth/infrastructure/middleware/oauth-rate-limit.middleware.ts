import { warmCounter } from "@core/http/middlewares/warm-counter";
import rateLimit from "express-rate-limit";
import { env } from "@core/config";
import { createRateLimitStore } from "@core/http/middlewares/rate-limit-store";

/**
 * Per-IP limit of the two OAuth endpoints a stranger can make work for them:
 * registration writes a row, and an authorization request for a client known
 * by its URL makes the API fetch that URL. The token endpoint has no limit of
 * its own beyond the global one: guessing a 256-bit code or token is not a
 * risk, and a platform serves many users from few addresses.
 */
const limiter = (store: string) =>
  rateLimit({
    windowMs: env.RATE_LIMIT_PUBLIC_WINDOW_MS,
    max: env.RATE_LIMIT_PUBLIC_MAX,
    store: warmCounter(createRateLimitStore(store)),
    passOnStoreError: false,
    // OAuth's own error body: these endpoints never speak the API's envelope.
    handler: (_req, res) => {
      res.status(429).json({
        error: "temporarily_unavailable",
        error_description: "Too many requests",
      });
    },
    standardHeaders: true,
    legacyHeaders: false,
    // Behind `app.set("trust proxy", 1)`, as every other limiter.
    validate: { ip: false, keyGeneratorIpFallback: false },
  });

export const oauthRegisterRateLimit = limiter("oauth-register");
export const oauthAuthorizeRateLimit = limiter("oauth-authorize");
