import { useState } from "react";
import {
  useMutation,
  useInfiniteQuery,
  useQueryClient,
} from "@tanstack/react-query";
import type { Invite, Team } from "../domain/team";
import { repositories } from "@/core/di/repositories";
import { useNotify } from "@/shared/hooks/useNotify";
import type { AccountSeatDTO, PlatformFeature } from "@pingo/shared-types";
export function useTeam(account: AccountSeatDTO) {
  const { team } = repositories;

  const [editing, setEditing] = useState<string>();
  const [email, setEmail] = useState("");
  const [admin, setAdmin] = useState(false);
  const [features, setFeatures] = useState<PlatformFeature[]>([]);
  const { showError } = useNotify();
  const queryKey = ["team", account.id];
  const cache = useQueryClient();
  const list = useInfiniteQuery({
    queryKey,
    initialPageParam: null as Team["next"],
    queryFn: ({ pageParam, signal }) => team.list(pageParam, signal),
    getNextPageParam: (page) => page.next,
  });
  const data = list.data && {
    invitations: list.data.pages.flatMap((page) => page.invitations),
    members: list.data.pages.flatMap((page) => page.members),
  };
  const action = useMutation({
    mutationFn: (input: Invite | string | Parameters<typeof team.change>[0]) =>
      typeof input === "string"
        ? team.revoke(input)
        : "action" in input
          ? team.change(input)
          : team.invite(input),
    onSuccess: async (_, input) => {
      if (
        typeof input !== "string" &&
        "action" in input &&
        input.action === "TRANSFER"
      ) {
        window.location.reload();
        return;
      }
      setEditing(undefined);
      setEmail("");
      setFeatures([]);
      setAdmin(false);
      await cache.invalidateQueries({ queryKey });
    },
    onError: (error) => showError(error),
  });
  return {
    editing,
    setEditing,
    email,
    setEmail,
    admin,
    setAdmin,
    features,
    setFeatures,
    data,
    list,
    action,
  };
}
