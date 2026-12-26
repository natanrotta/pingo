import { AuthSubmitButton } from "../components/AuthSubmitButton";
import type { LoginChallengeDTO } from "@pingo/shared-types";
import { repositories } from "@/core/di/repositories";
import { Suspense, useState, useEffect } from "react";
import { Button, Flex, Icon, Input, Link, Stack, Text } from "@chakra-ui/react";
import { Field } from "@/components/ui/field";
import { Controller, useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useTranslation } from "react-i18next";
import { Link as RouterLink, useLocation, useNavigate } from "react-router-dom";
import { FiArrowRight } from "@/shared/components/icons";
import { ROUTE_PATHS } from "@/app/router/RoutePaths";
import { lazyWithRetry } from "@/app/router/lazyWithRetry";
import { isRateLimitError } from "@/core/errors/AppError";
import { useAuth } from "@/modules/auth/presentation/context/useAuth";
import { resolveSignInRedirect } from "@/modules/auth/presentation/utils/postAuthDestination";
import { useNotify } from "@/shared/hooks/useNotify";
import { PasswordField } from "@/shared/components/forms/PasswordField";
import { GoogleSignInButton } from "@/modules/auth/presentation/components/GoogleSignInButton";
import { AuthSplitLayout } from "@/modules/auth/presentation/components/AuthSplitLayout";
import { AuthCard } from "@/modules/auth/presentation/components/AuthCard";
import { AuthDivider } from "@/modules/auth/presentation/components/AuthDivider";
import {
  buildSignInSchema,
  type SignInFormValues,
} from "@/modules/auth/domain/schemas";

// Local quick login. Vite replaces both values at build time, so a production
// build drops the import (and fails if it ever leaks: see vite.config.ts). The
// e2e server turns it off to keep the page identical to production.
const DevQuickLogin =
  import.meta.env.MODE === "development" &&
  import.meta.env.VITE_DEV_QUICK_LOGIN !== "false"
    ? lazyWithRetry(() =>
        import("@/modules/development/presentation/components/DevQuickLogin").then(
          (m) => ({
            default: m.DevQuickLogin,
          }),
        ),
      )
    : null;

export function SignInPage() {
  const { t, i18n } = useTranslation("auth");
  const navigate = useNavigate();
  const location = useLocation();
  const { showError } = useNotify();
  const { signIn, signInWithGoogle, isSubmitting } = useAuth();

  // Slide in from the left when arriving from register; fade up otherwise.
  const fromRegister =
    (location.state as { from?: string } | null)?.from === "register";

  const {
    register,
    handleSubmit,
    control,
    formState: { errors },
  } = useForm<SignInFormValues>({
    resolver: zodResolver(buildSignInSchema()),
    defaultValues: { email: "", password: "" },
    mode: "onSubmit",
  });

  const handleGoogleSuccess = async (credential: string) => {
    try {
      // Forward UI locale so brand-new accounts reaching here via Google
      // get user.language seeded correctly. Existing accounts ignore it.
      const session = await signInWithGoogle({
        credential,
        language: i18n.language,
      });
      navigate(resolveSignInRedirect(location.state, session.user), {
        replace: true,
      });
    } catch (error) {
      showError(
        isRateLimitError(error) ? error : undefined,
        t("signIn.googleError"),
      );
    }
  };

  const [challenge, setChallenge] = useState<LoginChallengeDTO>();
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [now, setNow] = useState(Date.now);
  const [resendAt, setResendAt] = useState(0);
  useEffect(() => {
    if (!challenge) return;
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [challenge]);
  async function requestCode(values?: SignInFormValues) {
    if (busy) return;
    setBusy(true);
    try {
      const next = values
        ? await repositories.auth.beginLogin(values)
        : challenge &&
          (await repositories.auth.resendLogin(challenge.challengeId));
      setCode("");
      setNow(Date.now());
      setResendAt(Date.now() + 60000);
      setChallenge(next);
    } catch (error) {
      showError(
        isRateLimitError(error) ? error : undefined,
        t("signIn.authError"),
      );
    } finally {
      setBusy(false);
    }
  }
  const onSubmit = handleSubmit(requestCode);
  if (challenge) {
    const remaining = Math.max(
      0,
      Math.ceil((Date.parse(challenge.expiresAt) - now) / 1000),
    );
    const cooldown = Math.max(0, Math.ceil((resendAt - now) / 1000));
    const verify = async () => {
      try {
        const session = await signIn({
          challengeId: challenge.challengeId,
          code,
        });
        navigate(resolveSignInRedirect(location.state, session.user), {
          replace: true,
        });
      } catch (error) {
        // Credential failures stay generic; a rate limit tells the user to wait.
        showError(
          isRateLimitError(error) ? error : undefined,
          t("signIn.invalidCode"),
        );
      }
    };
    return (
      <AuthSplitLayout>
        <AuthCard
          variant="split"
          title={t("signIn.code")}
          subtitle={challenge.email}
        >
          <Stack asChild gap={4}>
            <form
              onSubmit={(event) => {
                event.preventDefault();
                void verify();
              }}
            >
              <Field label={t("signIn.code")}>
                <Input
                  autoFocus
                  autoComplete="one-time-code"
                  inputMode="numeric"
                  pattern="[0-9]{6}"
                  maxLength={6}
                  required
                  value={code}
                  onChange={(e) =>
                    setCode(e.target.value.replace(/[^0-9]/g, ""))
                  }
                />
              </Field>
              <Text>{t("signIn.validity", { seconds: remaining })}</Text>
              <Button
                type="submit"
                disabled={!remaining || busy || code.length !== 6}
                loading={isSubmitting || busy}
              >
                {t("signIn.button")}
              </Button>
              <Button
                type="button"
                variant="outline"
                disabled={!!cooldown || busy || isSubmitting}
                onClick={() => void requestCode()}
              >
                {t("signIn.resend")}
                {cooldown ? " (" + cooldown + "s)" : ""}
              </Button>
              <Button
                type="button"
                variant="ghost"
                disabled={busy || isSubmitting}
                onClick={() => {
                  setChallenge(undefined);
                  setCode("");
                }}
              >
                {t("signIn.back")}
              </Button>
            </form>
          </Stack>
        </AuthCard>
      </AuthSplitLayout>
    );
  }

  return (
    <AuthSplitLayout>
      <AuthCard
        variant="split"
        title={t("signIn.title")}
        subtitle={t("signIn.subtitle")}
        enterFrom={fromRegister ? "left" : undefined}
      >
        <GoogleSignInButton
          onSuccess={handleGoogleSuccess}
          onError={() => showError(undefined, t("signIn.googleInitError"))}
        />

        <AuthDivider label={t("signIn.or")} />

        <Stack asChild gap={4}>
          <form onSubmit={onSubmit} noValidate>
            <Field
              invalid={Boolean(errors.email)}
              label={t("signIn.emailLabel")}
              errorText={errors.email?.message}
            >
              {/* F-H6 exception: RHF register() needs a ref-spread input; FormField is controlled-only. */}
              <Input
                type="email"
                placeholder={t("signIn.emailPlaceholder")}
                autoComplete="email"
                {...register("email")}
              />
            </Field>

            <Controller
              control={control}
              name="password"
              render={({ field }) => (
                <PasswordField
                  label={t("signIn.passwordLabel")}
                  value={field.value}
                  error={errors.password?.message}
                  onChange={field.onChange}
                  placeholder={t("signIn.passwordPlaceholder")}
                  autoComplete="current-password"
                />
              )}
            />

            <Flex justify="flex-end" mt={-1}>
              <Link asChild color="text.brand" fontSize="sm" fontWeight="500">
                <RouterLink to={ROUTE_PATHS.forgotPassword}>
                  {t("signIn.forgotPassword")}
                </RouterLink>
              </Link>
            </Flex>

            <AuthSubmitButton
              loading={isSubmitting || busy}
              loadingText={t("signIn.loading")}
            >
              {t("signIn.button")}
            </AuthSubmitButton>
          </form>
        </Stack>

        <Text color="text.secondary" fontSize="sm" mt={6} textAlign="center">
          {t("signIn.noAccount")}{" "}
          <Link
            asChild
            color="text.brand"
            fontWeight="600"
            display="inline-flex"
            alignItems="center"
            gap={1}
          >
            <RouterLink to={ROUTE_PATHS.register} state={{ from: "signIn" }}>
              {t("signIn.createAccount")}
              <Icon aria-hidden boxSize={3.5}>
                <FiArrowRight />
              </Icon>
            </RouterLink>
          </Link>
        </Text>
      </AuthCard>

      {DevQuickLogin && (
        <Suspense fallback={null}>
          <DevQuickLogin />
        </Suspense>
      )}
    </AuthSplitLayout>
  );
}
