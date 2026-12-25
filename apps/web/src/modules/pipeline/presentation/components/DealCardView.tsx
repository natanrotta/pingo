import { Checkbox } from "@/components/ui/checkbox";
import { memo } from "react";
import { Box, chakra, Flex, Icon, Stack, Text } from "@chakra-ui/react";
import { useTranslation } from "react-i18next";
import { Tooltip } from "@/components/ui/tooltip";
import { TagChip } from "@/modules/contacts";
import type { DealCard } from "@/modules/pipeline/domain/entities/Pipeline";
import {
  contactLineOf,
  daysInStage,
  STAGE_AGE_COLORS,
  stageAge,
  stageAgeTone,
  visibleTags,
} from "@/modules/pipeline/presentation/utils/dealCard";
import {
  FiCheck,
  FiClock,
  FiExternalLink,
  FiTrash2,
  FiX,
} from "@/shared/components/icons";
import {
  ActionMenu,
  type ActionMenuItem,
} from "@/shared/components/ui/ActionMenu";
import { AssigneeAvatar } from "@/shared/components/ui/AssigneeAvatar";
import { StatusBadge } from "@/shared/components/ui/StatusBadge";
import { formatCents, formatCentsCompact } from "@/shared/utils/money";
import { ContactAvatar } from "./ContactAvatar";

export interface DealActions {
  selected?: boolean;
  onSelect?: (ids: string[]) => void;
  onOpen: (deal: DealCard) => void;
  onClose: (deal: DealCard, status: "WON" | "LOST") => void;
  onRemove: (deal: DealCard) => void;
}

interface DealCardViewProps extends DealActions {
  deal: DealCard;
  /** "Now", the same for every card of the board. */
  now: number;
}

/** A deal in its column: the contact on a tinted avatar, its e-mail or phone,
 *  up to two tags and, under a hairline, won or lost, who it is with and the
 *  time in the stage. The ⋮ menu shows on hover or focus. */
export const DealCardView = memo(function DealCardView({
  deal,
  now,
  selected,
  onSelect,
  onOpen,
  onClose,
  onRemove,
}: DealCardViewProps) {
  const { t } = useTranslation("pipeline");
  const { t: tc } = useTranslation("common");
  const { shown, hidden } = visibleTags(deal);
  const { assignee } = deal;
  const assigneeLabel = assignee
    ? tc("assignee.current", {
        name: assignee.type === "user" ? tc("assignee.you") : assignee.name,
      })
    : null;
  const line = contactLineOf(deal);
  const days = daysInStage(deal.stageEnteredAt, now);
  const age = stageAge(deal.stageEnteredAt, now);
  const ageColor = STAGE_AGE_COLORS[stageAgeTone(days)];
  const isOpen = deal.status === "OPEN";
  const items: ActionMenuItem[] = [
    {
      label: t("deals.menu.open"),
      icon: FiExternalLink,
      onClick: () => onOpen(deal),
    },
    ...(isOpen
      ? [
          {
            label: t("deals.menu.won"),
            icon: FiCheck,
            onClick: () => onClose(deal, "WON"),
          },
          {
            label: t("deals.menu.lost"),
            icon: FiX,
            onClick: () => onClose(deal, "LOST"),
          },
        ]
      : // A closed deal opens again from its modal (status or stage).
        []),
    {
      label: t("deals.menu.remove"),
      icon: FiTrash2,
      isDanger: true,
      onClick: () => onRemove(deal),
    },
  ];

  return (
    <Stack
      as="article"
      aria-label={deal.contact.name}
      data-deal-card
      gap="2.5"
      p="3.5"
      pb="2.5"
      borderRadius="xl"
      borderWidth="1px"
      borderColor={selected ? "border.brand" : "border.subtle"}
      bg={selected ? "bg.brand.subtle" : "bg.surface"}
      boxShadow="xs"
      transition="border-color 0.15s, box-shadow 0.15s"
      _hover={{
        borderColor: selected ? "border.brand" : "border.default",
        boxShadow: "sm",
      }}
      data-cy="pipeline-deal"
    >
      <Flex align="center" gap="2.5" minW={0}>
        {onSelect ? (
          <Box
            display="inline-flex"
            onTouchStart={(e) => e.stopPropagation()}
            onPointerDown={(e) => e.stopPropagation()}
            onClick={(e) => e.stopPropagation()}
            onKeyDown={(e) => e.stopPropagation()}
          >
            <Checkbox
              size="sm"
              colorPalette="brand"
              checked={!!selected}
              onCheckedChange={() => onSelect([deal.id])}
              inputProps={{
                "aria-label": t("bulk.select", { name: deal.contact.name }),
              }}
            />
          </Box>
        ) : null}
        <ContactAvatar
          name={deal.contact.name}
          avatarRef={deal.contact.avatarRef}
        />
        <Box flex="1" minW={0}>
          <chakra.button
            type="button"
            display="block"
            maxW="full"
            textAlign="start"
            fontSize="sm"
            fontWeight="semibold"
            color="text.primary"
            lineHeight="1.35"
            truncate
            onClick={() => onOpen(deal)}
            _hover={{ textDecoration: "underline", textUnderlineOffset: "2px" }}
            data-cy="pipeline-deal-open"
          >
            {deal.contact.name}
          </chakra.button>
          {line ? (
            <Text fontSize="xs" color="text.muted" lineHeight="1.4" truncate>
              {line}
            </Text>
          ) : null}
        </Box>
        <Box
          css={{
            "& button": { opacity: 0, transition: "opacity 0.15s" },
            "[data-deal-card]:hover & button, & button:focus-visible, & button[aria-expanded=true]":
              { opacity: 1 },
            "@media (hover: none)": { "& button": { opacity: 1 } },
          }}
        >
          <ActionMenu
            items={items}
            triggerLabel={t("deals.menu.label", { name: deal.contact.name })}
          />
        </Box>
      </Flex>
      {shown.length > 0 ? (
        <Flex gap="1" wrap="wrap" minW={0}>
          {shown.map((tag) => (
            <TagChip key={tag.id} label={tag.label} color={tag.color} />
          ))}
          {hidden > 0 ? (
            <Flex
              as="span"
              align="center"
              h="5"
              px="1.5"
              borderRadius="full"
              bg="bg.muted"
              fontSize="2xs"
              fontWeight="medium"
              color="text.secondary"
            >
              {t("deals.moreTags", { count: hidden })}
            </Flex>
          ) : null}
        </Flex>
      ) : null}
      <Flex
        align="center"
        justify="space-between"
        gap="2"
        minW={0}
        pt="2"
        borderTopWidth="1px"
        borderColor="border.subtle"
      >
        {isOpen ? (
          deal.valueCents !== null ? (
            <Text
              fontSize="sm"
              fontWeight="semibold"
              color="text.primary"
              textStyle="numeric"
              truncate
              title={formatCents(deal.valueCents)}
              data-cy="pipeline-deal-value"
            >
              {formatCentsCompact(deal.valueCents)}
            </Text>
          ) : (
            <span />
          )
        ) : (
          <Flex align="center" gap="2" minW={0}>
            {deal.lostReason ? (
              // Why it was lost, on the badge's hover: the card stays short.
              <Tooltip
                content={t("deals.card.lostReason", {
                  reason: deal.lostReason,
                })}
                positioning={{ placement: "top" }}
                openDelay={200}
              >
                <chakra.span
                  display="inline-flex"
                  tabIndex={0}
                  borderRadius="full"
                  data-cy="pipeline-deal-lost-reason"
                >
                  <StatusBadge
                    status="error"
                    label={t(`deals.status.${deal.status}`)}
                  />
                </chakra.span>
              </Tooltip>
            ) : (
              <StatusBadge
                status={deal.status === "WON" ? "success" : "error"}
                label={t(`deals.status.${deal.status}`)}
              />
            )}
          </Flex>
        )}
        <Flex align="center" gap="2" flexShrink={0}>
          {assignee && assigneeLabel ? (
            <Tooltip
              content={assigneeLabel}
              positioning={{ placement: "top" }}
              openDelay={200}
            >
              <chakra.span
                display="inline-flex"
                transition="transform 150ms var(--chakra-easings-bounce)"
                _hover={{ transform: "scale(1.12)" }}
                data-cy="pipeline-deal-assignee-avatar"
              >
                <AssigneeAvatar
                  assignee={assignee}
                  name={assigneeLabel}
                  size={20}
                />
              </chakra.span>
            </Tooltip>
          ) : null}
          <Flex
            align="center"
            gap="1"
            color={ageColor}
            title={t("deals.ageLabel", { count: days })}
            data-cy="pipeline-deal-age"
          >
            <Icon boxSize="3" aria-hidden>
              <FiClock />
            </Icon>
            <Text
              fontSize="xs"
              fontWeight="medium"
              fontVariantNumeric="tabular-nums"
            >
              {t(`deals.ageShort.${age.unit}`, { count: age.count })}
            </Text>
          </Flex>
        </Flex>
      </Flex>
    </Stack>
  );
});
