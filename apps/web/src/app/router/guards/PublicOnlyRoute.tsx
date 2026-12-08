import type { PropsWithChildren } from "react";
import { Navigate, useLocation } from "react-router-dom";
import {
  getPostAuthDestination,
  resolveSignInRedirect,
  useAuth,
} from "@/modules/auth";

export function PublicOnlyRoute({ children }: PropsWithChildren) {
  const { isAuthenticated, isLoading, user } = useAuth();
  const location = useLocation();

  if (isLoading) {
    return <>{children}</>;
  }

  if (isAuthenticated) {
    // Back to the page that asked for the session, when one did.
    const to = user?.emailVerified
      ? resolveSignInRedirect(location.state, user)
      : getPostAuthDestination(user);
    return <Navigate to={to} replace />;
  }

  return <>{children}</>;
}
