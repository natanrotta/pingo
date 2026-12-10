import { useContext } from "react";
import type { UserAvatarRef } from "@pingo/shared-types";
import { AuthContext } from "@/modules/auth/presentation/context/authContextValue";

/**
 * The illustration of the signed-in user, for a place that draws "you" with
 * no user at hand (the option of a menu or of a filter). The account has one
 * user, so this is every person's picture. `null` without a session; unlike
 * `useAuth`, it does not need the provider, so a part that only draws it can
 * be rendered alone.
 */
export function useUserAvatarRef(): UserAvatarRef | null {
  return useContext(AuthContext)?.user?.avatarRef ?? null;
}
