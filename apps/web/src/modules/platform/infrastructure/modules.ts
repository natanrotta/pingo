import type { PlatformFeature } from "@pingo/shared-types";
import { httpClient } from "@/core/http/httpClient";
export interface Preview {
  accountId: string;
  name: string;
  version: number;
  selected: PlatformFeature[];
  rollbackKeys: PlatformFeature[] | null;
  added: PlatformFeature[];
  removed: PlatformFeature[];
  inactive: PlatformFeature[];
  affectedMembers: number;
  affectedInvitations: number;
}
export const platform = {
  preview: (id: string, keys?: PlatformFeature[]) =>
    httpClient.post<never, Preview>(
      "/platform/modules/" + encodeURIComponent(id) + "/preview",
      { keys },
    ),
  commit: (preview: Preview, confirmed: boolean) =>
    httpClient.put<never, Preview>("/platform/modules/" + preview.accountId, {
      keys: preview.selected,
      version: preview.version,
      confirmed,
    }),
};
