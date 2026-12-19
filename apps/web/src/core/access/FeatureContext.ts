import { createContext, useContext } from "react";
import { PLATFORM_FEATURES, type PlatformFeature } from "@pingo/shared-types";

// ProtectedRoute always provides the server-resolved seat, including an empty set.
// Standalone component previews can render without an authenticated router.
export const FeatureContext =
  createContext<readonly PlatformFeature[]>(PLATFORM_FEATURES);
export function useFeature(key: PlatformFeature) {
  return useContext(FeatureContext).includes(key);
}

export const TagOptionsContext = createContext(false);
export function useTagOptions() {
  const options = useContext(TagOptionsContext);
  return useFeature("TAGS") || options;
}
