import {
  FeatureContext,
  TagOptionsContext,
} from "@/core/access/FeatureContext";
import { activeNavigationIndex, navigationFor } from "@/app/layout/navigation";
import type { PropsWithChildren } from "react";
import { matchPath, Navigate, useLocation } from "react-router-dom";
import { Invitation } from "@/modules/team/presentation/Invitation";
import { invitation } from "@/modules/team/application/invitation";
import { AccountPicker } from "@/modules/auth/presentation/components/AccountPicker";
import { useAuth } from "@/modules/auth";
import { ROUTE_PATHS } from "@/app/router/RoutePaths";
import { AppShellSkeleton } from "@/app/layout/AppShellSkeleton";

/**
 * Gate for every authenticated route. Unauthenticated users are sent to
 * /sign-in, preserving the intended destination in navigation state.
 */
export function ProtectedRoute({ children }: PropsWithChildren) {
  const { isAuthenticated, isLoading, user } = useAuth();
  const location = useLocation();

  if (isLoading) {
    return <AppShellSkeleton />;
  }

  if (!isAuthenticated) {
    return (
      <Navigate to={ROUTE_PATHS.signIn} replace state={{ from: location }} />
    );
  }

  if (invitation) return <Invitation token={invitation} />;
  if (user?.accounts && !user.active) return <AccountPicker />;
  if (
    matchPath(ROUTE_PATHS.apiReference, location.pathname) &&
    !user?.active?.features.includes("PUBLIC_API")
  ) {
    return <Navigate replace to={ROUTE_PATHS.settings} />;
  }
  const available = navigationFor(user?.active);
  if (
    activeNavigationIndex(location.pathname) >= 0 &&
    activeNavigationIndex(location.pathname, available) < 0
  )
    return <Navigate replace to={available[0]?.to ?? ROUTE_PATHS.settings} />;
  return (
    <FeatureContext.Provider value={user?.active?.features ?? []}>
      <TagOptionsContext.Provider value={!!user?.active?.tagOptions}>
        {children}
      </TagOptionsContext.Provider>
    </FeatureContext.Provider>
  );
}
