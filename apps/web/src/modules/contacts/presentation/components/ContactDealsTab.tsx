import { retryDeadline } from "@/core/errors/AppError";
import { memo } from "react";
import { Link as RouterLink } from "react-router-dom";
import { Box, Flex, Icon, Skeleton, Stack, Text } from "@chakra-ui/react";
import { useTranslation } from "react-i18next";
import type { ContactDealDTO, DealStatus } from "@pingo/shared-types";
import { ROUTE_PATHS } from "@/app/router/RoutePaths";
import { TagDot } from "@/modules/contacts/presentation/components/TagDot";
import { useContactDeals } from "@/modules/contacts/application/query/useContactDeals";
import { FiBriefcase, FiChevronRight } from "@/shared/components/icons";
import { LoadMoreFooter } from "@/shared/components/ui/LoadMoreFooter";
import { EmptyState } from "@/shared/components/ui/EmptyState";

const DAY_MS = 24 * 60 * 60 * 1000;

/** The dot of a deal's status, in the palette of the tags. */
const STATUS_DOT: Record<DealStatus, string> = {
  OPEN: "blue",
  WON: "green",
  LOST: "red",
};

/** The board of the deal's origin with the deal open (`DealsBoard` reads
 *  `?deal=`). */
function contactDealPath(
  deal: Pick<ContactDealDTO, "id" | "pipelineId">,
): string {
  const board = ROUTE_PATHS.pipeline.replace(
    "/:pipelineId?",
    `/${encodeURIComponent(deal.pipelineId)}`,
  );
  return `${board}?${new URLSearchParams({ deal: deal.id })}`;
}

interface ContactDealsTabProps {
  contactId: string;
  now: number;
}

/**
 * The contact's deals in every origin: its stage, where it is (group ›
 * origin), how long in the stage, who has it, and its status. A line opens
 * the deal on its board.
 */
export function ContactDealsTab({ contactId, now }: ContactDealsTabProps) {
  const { t } = useTranslation("contacts");
  const query = useContactDeals(contactId);

  if (query.isPending) {
    return (
      <Stack gap="2" data-cy="contact-deals-loading">
        <Skeleton h="14" borderRadius="lg" />
        <Skeleton h="14" borderRadius="lg" />
      </Stack>
    );
  }
  if (query.isError && !query.data) {
    return (
      <EmptyState
        size="sm"
        icon={FiBriefcase}
        title={t("deals.error.title")}
        description={t("deals.error.description")}
        actionLabel={t("deals.error.retry")}
        onAction={() => void query.refetch()}
      />
    );
  }
  const deals = query.data.pages.flatMap((page) => page.deals);
  if (deals.length === 0) {
    return (
      <EmptyState
        size="sm"
        icon={FiBriefcase}
        title={t("deals.empty.title")}
        description={t("deals.empty.description")}
      />
    );
  }
  return (
    <Stack as="ul" gap="1" listStyleType="none" data-cy="contact-deals">
      {deals.map((deal) => (
        <ContactDealRow key={deal.id} deal={deal} now={now} />
      ))}
      {query.hasNextPage && (
        <Box as="li">
          <LoadMoreFooter
            failed={query.isFetchNextPageError}
            retryAt={retryDeadline(query)}
            isLoading={query.isFetching}
            onLoadMore={() =>
              void query.fetchNextPage({ cancelRefetch: false })
            }
          />
        </Box>
      )}
    </Stack>
  );
}

const ContactDealRow = memo(function ContactDealRow({
  deal,
  now,
}: {
  deal: ContactDealDTO;
  now: number;
}) {
  const { t } = useTranslation("contacts");
  const days = Math.max(
    0,
    Math.floor((now - new Date(deal.stageEnteredAt).getTime()) / DAY_MS),
  );
  const place = [deal.groupName, deal.pipelineName].filter(Boolean).join(" › ");
  const details = [
    place,
    t("deals.inStage", { count: days }),
    deal.assignee?.name,
  ].filter(Boolean);

  return (
    <Box as="li">
      <Flex
        asChild
        align="center"
        gap="3"
        px="3"
        py="2.5"
        borderRadius="lg"
        color="inherit"
        textDecoration="none"
        transition="background-color 150ms"
        _hover={{ bg: "bg.hover", textDecoration: "none" }}
        _focusVisible={{
          outline: "2px solid",
          outlineColor: "border.brand",
          outlineOffset: "-2px",
        }}
        data-cy="contact-deal"
      >
        <RouterLink to={contactDealPath(deal)}>
          <TagDot color={deal.stageColor} size="md" />
          <Box flex="1" minW={0}>
            <Text textStyle="body" fontWeight="semibold" truncate>
              {deal.stageName}
            </Text>
            <Text textStyle="caption" color="text.secondary" truncate>
              {details.join(" · ")}
            </Text>
          </Box>
          <Flex align="center" gap="1.5" flexShrink={0}>
            <TagDot color={STATUS_DOT[deal.status]} />
            <Text textStyle="body">{t(`deals.status.${deal.status}`)}</Text>
          </Flex>
          <Icon boxSize="4" color="text.muted" aria-hidden>
            <FiChevronRight />
          </Icon>
        </RouterLink>
      </Flex>
    </Box>
  );
});
