import { retryDeadline } from "@/core/errors/AppError";
import { useMemo, useState } from "react";
import { Text } from "@chakra-ui/react";
import { useTranslation } from "react-i18next";
import type { LostReason } from "@/modules/pipeline/domain/entities/Pipeline";
import {
  useCreateLostReason,
  useLostReasonPage,
} from "@/modules/pipeline/presentation/hooks/usePipelineDeals";
import { SearchSelect } from "@/shared/components/ui/SearchSelect";
import { useDebounce } from "@/shared/hooks/useDebounce";

interface LostReasonSelectProps {
  value: LostReason | null;
  onChange: (reason: LostReason) => void;
}

/** Why a deal was lost: one of the account's reasons, searched, or a new one
 *  made on the spot. */
export function LostReasonSelect({ value, onChange }: LostReasonSelectProps) {
  const { t } = useTranslation("pipeline");
  const [search, setSearch] = useState("");
  const debounced = useDebounce(search, 250).trim();
  const [isOpen, setOpen] = useState(false);
  const page = useLostReasonPage(debounced, isOpen);
  const create = useCreateLostReason();
  const items = useMemo(
    () => page.data?.pages.flatMap((item) => item.reasons) ?? [],
    [page.data],
  );

  return (
    <SearchSelect<LostReason>
      onOpenChange={setOpen}
      label={t("deals.close.reason")}
      placeholder={t("deals.close.reasonPlaceholder")}
      searchPlaceholder={t("deals.close.reasonSearch")}
      value={
        value ? (
          <Text fontSize="sm" color="text.primary" truncate>
            {value.label}
          </Text>
        ) : null
      }
      search={search}
      onSearchChange={setSearch}
      items={items}
      getKey={(reason) => reason.id}
      renderItem={(reason) => (
        <Text fontSize="sm" color="text.primary" truncate>
          {reason.label}
        </Text>
      )}
      isSelected={(reason) =>
        reason.id === value?.id || reason.label === value?.label
      }
      onSelect={onChange}
      isLoading={page.isPending}
      hasMore={page.hasNextPage}
      loadFailed={page.isFetchNextPageError}
      retryAt={retryDeadline(page)}
      isLoadingMore={page.isFetching || page.isPlaceholderData}
      onLoadMore={() => void page.fetchNextPage()}
      createLabel={t("deals.close.newReason")}
      onCreate={async (label) => onChange(await create.mutateAsync(label))}
      isCreating={create.isPending}
      hasLabel={(label) =>
        items.some((item) => item.label.toLowerCase() === label.toLowerCase())
      }
      emptyText={t("deals.close.noReasons")}
      data-cy="pipeline-lost-reason"
    />
  );
}
