export type {
  AuthUser,
  AuthSession,
  SignInInput,
  SignUpInput,
  GoogleSignInInput,
  UpdateProfileInput,
} from "@/modules/auth/domain/entities/AuthUser";

export { useAuth } from "@/modules/auth/presentation/context/useAuth";
export { useUserAvatarRef } from "@/modules/auth/presentation/hooks/useUserAvatarRef";
export {
  useChangeLanguage,
  type LanguageOption,
} from "@/modules/auth/presentation/hooks/useChangeLanguage";
export {
  getPostAuthDestination,
  resolveSignInRedirect,
} from "@/modules/auth/presentation/utils/postAuthDestination";
export { useSelectAccount } from "./presentation/context/useSelectAccount";
