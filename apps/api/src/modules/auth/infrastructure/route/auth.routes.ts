import { identityBudget } from "@core/http/middlewares/identity-budget";
import { z } from "zod";
import {
  loginVerifyLimit,
  loginResendLimit,
  refreshLimit,
} from "@core/http/middlewares/auth-rate-limit.middleware";
import { Router } from "express";
import { container } from "tsyringe";
import { AuthController } from "../controller/auth.controller";
import {
  validateRequest,
  asyncHandler,
  authMiddleware,
  emailVerificationAuthMiddleware,
  authRateLimit,
} from "@core/http/middlewares";
import {
  SignInDTOSchema,
  SignUpDTOSchema,
  RefreshTokenDTOSchema,
  UpdateProfileDTOSchema,
  GoogleSignInDTOSchema,
  RequestPasswordResetDTOSchema,
  ResetPasswordDTOSchema,
  VerifyEmailPinDTOSchema,
} from "@modules/auth/application/dto/auth.dto";

const authRoutes = Router();
const authController = container.resolve(AuthController);

authRoutes.post(
  "/sign-up",
  authRateLimit,
  validateRequest({ body: SignUpDTOSchema }),
  asyncHandler(authController.signUp.bind(authController)),
);

authRoutes.post(
  "/sign-in",
  authRateLimit,
  validateRequest({ body: SignInDTOSchema }),
  identityBudget("password"),
  asyncHandler(authController.signIn.bind(authController)),
);

const challenge = z.object({ challengeId: z.string().uuid() });
authRoutes.post(
  "/sign-in/verify",
  loginVerifyLimit,
  validateRequest({
    body: challenge.extend({ code: z.string().regex(/^[0-9]{6}$/) }),
  }),
  asyncHandler(authController.verifyLogin.bind(authController)),
);
authRoutes.post(
  "/sign-in/resend",
  loginResendLimit,
  validateRequest({ body: challenge }),
  asyncHandler(authController.resendLogin.bind(authController)),
);
authRoutes.post(
  "/google",
  authRateLimit,
  validateRequest({ body: GoogleSignInDTOSchema }),
  asyncHandler(authController.googleSignIn.bind(authController)),
);

authRoutes.post(
  "/password/request-reset",
  authRateLimit,
  validateRequest({ body: RequestPasswordResetDTOSchema }),
  identityBudget("recovery"),
  asyncHandler(authController.requestPasswordReset.bind(authController)),
);

authRoutes.post(
  "/password/reset",
  authRateLimit,
  validateRequest({ body: ResetPasswordDTOSchema }),
  asyncHandler(authController.resetPassword.bind(authController)),
);

authRoutes.post(
  "/refresh",
  refreshLimit,
  validateRequest({ body: RefreshTokenDTOSchema }),
  asyncHandler(authController.refresh.bind(authController)),
);

// E-mail confirmation (PIN) — accept ONLY the `email:verify`-scoped token
// issued at sign-up. Rate-limited like the rest of the auth surface; the
// use cases enforce the resend cooldown + brute-force lockout on top.
authRoutes.post(
  "/email-verification/send",
  authRateLimit,
  emailVerificationAuthMiddleware(),
  asyncHandler(authController.sendEmailVerificationPin.bind(authController)),
);

authRoutes.post(
  "/email-verification/verify",
  authRateLimit,
  emailVerificationAuthMiddleware(),
  validateRequest({ body: VerifyEmailPinDTOSchema }),
  asyncHandler(authController.verifyEmailPin.bind(authController)),
);

authRoutes.post(
  "/sign-out",
  authMiddleware(),
  asyncHandler(authController.signOut.bind(authController)),
);

authRoutes.get(
  "/me",
  authMiddleware(),
  asyncHandler(authController.me.bind(authController)),
);

authRoutes.put(
  "/profile",
  authMiddleware(),
  validateRequest({ body: UpdateProfileDTOSchema }),
  asyncHandler(authController.updateProfile.bind(authController)),
);

authRoutes.delete(
  "/account",
  authMiddleware(),
  asyncHandler(authController.deleteAccount.bind(authController)),
);

authRoutes.post(
  "/select-account",
  authMiddleware(),
  validateRequest({ body: z.object({ accountId: z.string().uuid() }) }),
  asyncHandler(authController.selectAccount.bind(authController)),
);
export { authRoutes };
