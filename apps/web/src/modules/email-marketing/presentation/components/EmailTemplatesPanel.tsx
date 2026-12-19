import { useRetryBlocked } from "@/shared/hooks/useRetryBlocked";
import { retryDeadline } from "@/core/errors/AppError";
import { useMemo, useState } from "react";
import { Box, Flex, Icon, Text } from "@chakra-ui/react";
import { useTranslation } from "react-i18next";
import { FiFileText, FiMail, FiSearch } from "@/shared/components/icons";
import { TableSkeleton } from "@/shared/components/skeletons/TableSkeleton";
import { CountBadge } from "@/shared/components/ui/CountBadge";
import {
  DataTable,
  type DataTableColumn,
} from "@/shared/components/ui/DataTable";
import { EmptyState } from "@/shared/components/ui/EmptyState";
import { FilterBar } from "@/shared/components/ui/FilterBar";
import { Panel } from "@/shared/components/ui/Panel";
import type { EmailTemplate } from "@/modules/email-marketing/domain/entities/EmailMarketing";
import { searchTemplates } from "@/modules/email-marketing/presentation/utils/templateForm";
import { useEmailTemplates } from "@/modules/email-marketing/presentation/hooks/useEmailTemplates";
import { shortDayTime } from "@/modules/email-marketing/presentation/utils/campaignDisplay";

const getRowId = (template: EmailTemplate) => template.id;

interface EmailTemplatesPanelProps {
  onOpen: (template: EmailTemplate) => void;
  onNew: () => void;
}

/** Templates: the account's e-mail templates, the last edited first, found by
 *  name or subject. A row opens the editor. */
export function EmailTemplatesPanel({
  onOpen,
  onNew,
}: EmailTemplatesPanelProps) {
  const { t } = useTranslation("emailMarketing");
  const [search, setSearch] = useState("");
  const listQuery = useEmailTemplates();
  const retryBlocked = useRetryBlocked(retryDeadline(listQuery));
  const { data: templates, isPending, isError, refetch } = listQuery;
  const shown = useMemo(
    () => searchTemplates(templates ?? [], search),
    [templates, search],
  );

  const columns = useMemo<DataTableColumn<EmailTemplate>[]>(
    () => [
      {
        key: "template",
        header: t("templates.table.template"),
        width: "minmax(260px, 3fr)",
        render: (template) => (
          <Flex align="center" gap="3" minW={0}>
            <Flex
              align="center"
              justify="center"
              boxSize="9"
              flexShrink={0}
              borderRadius="md"
              bg="bg.sunken"
              borderWidth="1px"
              borderColor="border.subtle"
              color="text.secondary"
            >
              <Icon boxSize="4" aria-hidden>
                <FiFileText />
              </Icon>
            </Flex>
            <Flex direction="column" minW={0} lineHeight="1.35">
              <Text
                fontSize="sm"
                fontWeight="500"
                color="text.primary"
                truncate
              >
                {template.name}
              </Text>
              <Text fontSize="xs" color="text.muted" truncate>
                {template.subject}
              </Text>
            </Flex>
          </Flex>
        ),
      },
      {
        key: "campaigns",
        header: t("templates.table.campaigns"),
        width: "140px",
        render: (template) => (
          <Box
            as="span"
            display="inline-flex"
            alignItems="center"
            h="5"
            px="2"
            borderRadius="full"
            bg="bg.sunken"
            fontSize="xs"
            color="text.secondary"
            fontVariantNumeric="tabular-nums"
            data-cy="email-template-campaigns"
          >
            {t("templates.campaignCount", { count: template.campaignCount })}
          </Box>
        ),
      },
      {
        key: "updatedAt",
        header: t("templates.table.updatedAt"),
        width: "140px",
        align: "end",
        render: (template) => (
          <Text
            fontSize="sm"
            color="text.secondary"
            fontVariantNumeric="tabular-nums"
          >
            {shortDayTime(template.updatedAt)}
          </Text>
        ),
      },
    ],
    [t],
  );

  if (isError && !templates) {
    return (
      <EmptyState
        icon={FiMail}
        title={t("templates.loadError")}
        description={t("templates.loadErrorDescription")}
        actionLabel={t("campaigns.retry")}
        actionDisabled={retryBlocked || listQuery.isFetching}
        onAction={() => void refetch()}
      />
    );
  }
  if (!isPending && templates.length === 0) {
    return (
      <EmptyState
        icon={FiMail}
        title={t("templates.emptyTitle")}
        description={t("templates.emptyDescription")}
        actionLabel={t("templates.new")}
        onAction={onNew}
      />
    );
  }

  return (
    <Panel
      title={
        <Flex align="center" gap="2">
          {t("templates.all")}
          <CountBadge count={templates?.length ?? 0} variant="subtle" />
        </Flex>
      }
      actions={
        <Box w={{ base: "full", md: "260px" }}>
          <FilterBar
            size="sm"
            searchValue={search}
            onSearchChange={setSearch}
            searchPlaceholder={t("templates.search")}
          />
        </Box>
      }
      // Fills what the header leaves of the page; the table scrolls inside.
      flexGrow={1}
      flexBasis="0px"
      minH="360px"
    >
      {isPending ? (
        <TableSkeleton rows={4} columns={3} hasAvatar={false} />
      ) : (
        <DataTable
          columns={columns}
          rows={shown}
          getRowId={getRowId}
          ariaLabel={t("templates.title")}
          onRowClick={onOpen}
          rowHeight="64px"
          minWidth="640px"
          empty={
            <EmptyState
              icon={FiSearch}
              title={t("templates.noResults")}
              description={t("templates.noResultsDescription")}
              size="sm"
            />
          }
        />
      )}
    </Panel>
  );
}
