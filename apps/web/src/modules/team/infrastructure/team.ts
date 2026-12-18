import { httpClient } from "@/core/http/httpClient";
import type { Role, Invite, Team } from "../domain/team";
import type { PlatformFeature } from "@pingo/shared-types";
export const team = {
  change: (input: {
    id: string;
    action: "TRANSFER" | "REMOVE" | "UPDATE";
    role?: Role;
    features?: PlatformFeature[];
  }) => httpClient.post("/team/members/" + input.id, input),
  list: () => httpClient.get<never, Team>("/team"),
  invite: (input: Invite) => httpClient.post("/team/invitations", input),
  revoke: (id: string) => httpClient.delete("/team/invitations/" + id),
  preview: (token: string) =>
    httpClient.post<never, { name: string; role: Role }>("/team/preview", {
      token,
    }),
  accept: (token: string) =>
    httpClient.post<never, { accountId: string }>("/team/accept", { token }),
};
