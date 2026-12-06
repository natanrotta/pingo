import { memo } from "react";
import { Box, chakra, Flex, Stack, Text } from "@chakra-ui/react";
import { useTranslation } from "react-i18next";
import { TagChip } from "@/modules/contacts";
import type { DealCard } from "@/modules/pipeline/domain/entities/Pipeline";
import {
  contactLineOf,
  daysInStage,
  STAGE_AGE_COLORS,
  stageAgeTone,
  visibleTags,
} from "@/modules/pipeline/presentation/utils/dealCard";
import {
  FiCheck,
  FiCornerUpLeft,
  FiExternalLink,
  FiTrash2,
  FiX,
} from "@/shared/components/icons";
import { ActionMenu, type ActionMenuItem } from "@/shared/components/ui/ActionMenu";
import { ChatAvatar } from "@/shared/components/ui/ChatAvatar";
import { StatusBadge } from "@/shared/components/ui/StatusBadge";

export interface DealActions {
  onOpen: (deal: DealCard) => void;
  onClose: (deal: DealCard, status: "WON" | "LOST") => void;
  onReopen: (deal: DealCard) => void;
  onRemove: (deal: DealCard) => void;
}

interface DealCardViewProps extends DealActions {
  deal: DealCard;
  /** "Now", the same for every card of the board. */
  now: number;
}

/** A deal in its column: the contact, its e-mail or phone, up to two tags,
 *  the time in the stage and the ⋮ menu. A closed one says won or lost. */
export const DealCardView = memo(function DealCardView({
  deal,
  now,
  onOpen,
  onClose,
  onReopen,
  onRemove,
}: DealCardViewProps) {
  const { t } = useTranslation("pipeline");
  const { shown, hidden } = visibleTags(deal);
  const line = contactLineOf(deal);
  const days = daysInStage(deal.stageEnteredAt, now);
  const isOpen = deal.status === "OPEN";
  const items: ActionMenuItem[] = [
    { label: t("deals.menu.open"), icon: FiExternalLink, onClick: () => onOpen(deal) },
    ...(isOpen
      ? [
          { label: t("deals.menu.won"), icon: FiCheck, onClick: () => onClose(deal, "WON") },
          { label: t("deals.menu.lost"), icon: FiX, onClick: () => onClose(deal, "LOST") },
        ]
      : [{ label: t("deals.menu.reopen"), icon: FiCornerUpLeft, onClick: () => onReopen(deal) }]),
    { label: t("deals.menu.remove"), icon: FiTrash2, isDanger: true, onClick: () => onRemove(deal) },
  ];

  return (
    <Stack
      as="article"
      aria-label={deal.contact.name}
      gap="2"
      p="3"
      borderRadius="10px"
      borderWidth="1px"
      borderColor="border.subtle"
      bg="bg.surface"
      _hover={{ borderColor: "border.strong" }}
      data-cy="pipeline-deal"
    >
      <Flex align="center" gap="2" minW={0}>
        <ChatAvatar name={deal.contact.name} size="sm" />
        <Box flex="1" minW={0}>
          <chakra.button
            type="button"
            display="block"
            maxW="full"
            textAlign="start"
            fontSize="sm"
            fontWeight="semibold"
            color="text.primary"
            truncate
            onClick={() => onOpen(deal)}
            _hover={{ textDecoration: "underline" }}
            data-cy="pipeline-deal-open"
          >
            {deal.contact.name}
          </chakra.button>
          {line ? (
            <Text fontSize="xs" color="text.muted" truncate>
              {line}
            </Text>
          ) : null}
        </Box>
        <ActionMenu
          items={items}
          triggerLabel={t("deals.menu.label", { name: deal.contact.name })}
        />
      </Flex>
      {shown.length > 0 ? (
        <Flex gap="1" wrap="wrap" minW={0}>
          {shown.map((tag) => (
            <TagChip key={tag.id} label={tag.label} color={tag.color} />
          ))}
          {hidden > 0 ? (
            <Text as="span" fontSize="xs" color="text.muted" alignSelf="center">
              {t("deals.moreTags", { count: hidden })}
            </Text>
          ) : null}
        </Flex>
      ) : null}
      <Flex align="center" justify="space-between" gap="2" minW={0}>
        {isOpen ? (
          <span />
        ) : (
          <Flex align="center" gap="2" minW={0}>
            <StatusBadge
              status={deal.status === "WON" ? "success" : "error"}
              label={t(`deals.status.${deal.status}`)}
            />
            {deal.lostReason ? (
              <Text fontSize="xs" color="text.muted" truncate>
                {deal.lostReason}
              </Text>
            ) : null}
          </Flex>
        )}
        <Text
          fontSize="xs"
          fontWeight="medium"
          color={STAGE_AGE_COLORS[stageAgeTone(days)]}
          title={t("deals.ageLabel", { count: days })}
          flexShrink={0}
          data-cy="pipeline-deal-age"
        >
          {t("deals.age", { count: days })}
        </Text>
      </Flex>
    </Stack>
  );
});
