import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import type { InboxAssigneeFilter } from "@pingo/shared-types";
import { repositories } from "@/core/di/repositories";
import { queryKeys } from "@/core/query/queryKeys";
import { STALE_TIMES } from "@/core/query/staleTimes";
import type { AssigneeLook } from "@/shared/components/ui/AssigneeAvatar";
import { useUserAvatarRef } from "@/modules/auth";
import { assigneeKey } from "./useInboxFilters";

interface OwnerOption {
  value: Exclude<InboxAssigneeFilter, string>;
  name: string;
  avatar: AssigneeLook;
}

export function useInboxAssignees(
  open: boolean,
  selected?: InboxAssigneeFilter,
) {
  const { t } = useTranslation("common");
  const { t: inbox } = useTranslation("conversations");
  const avatarRef = useUserAvatarRef();
  const query = useQuery({
    queryKey: queryKeys.conversations.assignees(),
    queryFn: ({ signal }) =>
      repositories.conversations.listInboxAssignees(signal),
    enabled: open || typeof selected === "object",
    staleTime: STALE_TIMES.volatile,
  });
  const options: OwnerOption[] = [];
  if (query.data) {
    const { userId, assignees } = query.data;
    options.push({
      value: { userId },
      name: t("assignee.you"),
      avatar: { type: "user", avatarRef },
    });
    for (const owner of assignees) {
      if (owner.type === "user" && owner.id === userId) continue;
      options.push({
        value:
          owner.type === "user" ? { userId: owner.id } : { agentId: owner.id },
        name: owner.name,
        avatar: owner,
      });
    }
  }
  const key = assigneeKey(selected);
  const selectedName = () => {
    if (!selected) return null;
    if (selected === "none") return t("assignee.nobody");
    if (selected === "both") return inbox("filters.ownerType.assigned");
    if (typeof selected === "string")
      return inbox(`filters.ownerType.${selected}`);
    return (
      options.find((item) => assigneeKey(item.value) === key)?.name ??
      t("assignee.label")
    );
  };
  return {
    options:
      selected === "user" || selected === "agent"
        ? options.filter((item) => item.avatar?.type === selected)
        : options,
    name: selectedName(),
    key,
    isLoading: query.isLoading,
    isError: query.isError,
    refetch: query.refetch,
  };
}
