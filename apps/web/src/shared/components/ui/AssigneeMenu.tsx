import { memo, useMemo } from "react";
import { Button, chakra, Icon } from "@chakra-ui/react";
import { useTranslation } from "react-i18next";
import type {
  AgentRefDTO,
  AssigneeDTO,
  SetAssigneeRequestDTO,
} from "@pingo/shared-types";
import {
  MenuContent,
  MenuRadioItem,
  MenuRadioItemGroup,
  MenuRoot,
  MenuSeparator,
  MenuTrigger,
} from "@/components/ui/menu";
import { FiChevronDown } from "@/shared/components/icons";
import { AssigneeAvatar } from "./AssigneeAvatar";

/** What is asked: the user of the session, an agent, or nobody (`null`). */
export type AssigneeTarget = SetAssigneeRequestDTO["assignee"];

interface AssigneeMenuProps {
  /** Who it is with now; `null` is nobody. */
  value: AssigneeDTO | null;
  /** The agents offered (the active ones). */
  agents: readonly AgentRefDTO[];
  /** The illustration of the session's user, which "you" shows: in the list
   *  and, being the newest, over the one `value` carries. */
  userAvatarRef?: string | null;
  /** Only told a choice other than the current one. */
  onChange: (target: AssigneeTarget) => void;
  /** A change is being saved. */
  isBusy?: boolean;
  /** `compact` sits in a header; `field` fills its column, like a select. */
  variant?: "compact" | "field";
  /** `false` inside a modal: the list renders in the dialog, not over it. */
  portalled?: boolean;
  dataCy?: string;
}

const USER = "user";
const NONE = "none";
const agentKey = (id: string) => `agent:${id}`;

const keyOf = (assignee: AssigneeDTO | null): string =>
  assignee === null
    ? NONE
    : assignee.type === "user"
      ? USER
      : agentKey(assignee.id);

const ITEM = {
  minH: "10",
  px: "2.5",
  gap: "2.5",
  borderRadius: "lg",
  fontSize: "sm",
} as const;

/**
 * Who a chat or a deal is with, and the menu that hands it over: to the user
 * of the session, to one of the agents, or to nobody. The account has one
 * user, so a person here is always "you".
 */
export const AssigneeMenu = memo(function AssigneeMenu({
  value,
  agents,
  userAvatarRef,
  onChange,
  isBusy = false,
  variant = "compact",
  portalled = true,
  dataCy = "assignee-menu",
}: AssigneeMenuProps) {
  const { t } = useTranslation("common");
  const current = keyOf(value);
  // The agent it is with stays in the list even when it is no longer offered.
  const offered = useMemo(
    () =>
      value?.type === "agent" && !agents.some(({ id }) => id === value.id)
        ? [...agents, value]
        : agents,
    [agents, value],
  );
  const name =
    value === null
      ? t("assignee.nobody")
      : value.type === "user"
        ? t("assignee.you")
        : value.name;
  const shortName = value === null ? t("assignee.nobodyShort") : name;
  const isField = variant === "field";
  // The account has one user: whoever `value` names is the session's.
  const user = {
    type: "user",
    avatarRef:
      userAvatarRef ?? (value?.type === "user" ? value.avatarRef : null),
  } as const;

  const choose = (key: string) => {
    if (key === current) return;
    if (key === USER) return onChange({ type: "user" });
    if (key === NONE) return onChange(null);
    onChange({ type: "agent", agentId: key.slice(agentKey("").length) });
  };

  return (
    <MenuRoot
      positioning={{
        placement: isField ? "bottom-start" : "bottom-end",
        sameWidth: isField,
      }}
    >
      <MenuTrigger asChild>
        <Button
          type="button"
          variant="outline"
          size={isField ? "md" : "sm"}
          w={isField ? "full" : undefined}
          justifyContent={isField ? "flex-start" : undefined}
          ps={isField ? "2.5" : "1.5"}
          gap="2"
          minW={0}
          fontWeight="500"
          disabled={isBusy}
          aria-label={t("assignee.current", { name })}
          data-cy={dataCy}
        >
          <AssigneeAvatar
            assignee={value?.type === "user" ? user : value}
            size={isField ? 24 : 22}
          />
          <chakra.span
            truncate
            flex={isField ? "1" : undefined}
            textAlign="start"
          >
            {isField ? name : shortName}
          </chakra.span>
          <Icon boxSize={3.5} color="text.muted" aria-hidden>
            <FiChevronDown />
          </Icon>
        </Button>
      </MenuTrigger>
      <MenuContent
        minW="240px"
        maxH="320px"
        overflowY="auto"
        p="1.5"
        borderRadius="xl"
        portalled={portalled}
      >
        <MenuRadioItemGroup
          value={current}
          onValueChange={(details) => choose(details.value)}
        >
          <MenuRadioItem value={USER} {...ITEM}>
            <AssigneeAvatar assignee={user} size={24} />
            <chakra.span truncate>{t("assignee.you")}</chakra.span>
          </MenuRadioItem>
          {offered.length > 0 ? (
            <chakra.div
              px="2.5"
              pt="2"
              pb="1"
              fontSize="2xs"
              fontWeight="600"
              color="text.muted"
              textTransform="uppercase"
              letterSpacing="0.04em"
              aria-hidden
            >
              {t("assignee.agents")}
            </chakra.div>
          ) : null}
          {offered.map((agent) => (
            <MenuRadioItem key={agent.id} value={agentKey(agent.id)} {...ITEM}>
              <AssigneeAvatar
                assignee={{ type: "agent", color: agent.color }}
                size={24}
              />
              <chakra.span truncate>{agent.name}</chakra.span>
            </MenuRadioItem>
          ))}
          <MenuSeparator />
          <MenuRadioItem value={NONE} {...ITEM}>
            <AssigneeAvatar assignee={null} size={24} />
            <chakra.span truncate>{t("assignee.nobody")}</chakra.span>
          </MenuRadioItem>
        </MenuRadioItemGroup>
      </MenuContent>
    </MenuRoot>
  );
});
