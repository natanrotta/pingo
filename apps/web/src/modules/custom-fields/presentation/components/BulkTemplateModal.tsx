import { useState } from "react";
import { useBulkTemplate } from "@/modules/custom-fields/application/query/useRecordCustomFields";
import { Button, Stack, Text } from "@chakra-ui/react";
import { useTranslation } from "react-i18next";
import { AppModal } from "@/shared/components/ui/AppModal";
import { FilterBar } from "@/shared/components/ui/FilterBar";
import { FiLink, FiUnlink } from "@/shared/components/icons";
import { useCustomFieldTemplates } from "@/modules/custom-fields/application/query/useCustomFieldTemplates";
import type { RecordKind } from "@/modules/custom-fields/domain/entities/CustomField";
import { searchTemplates } from "../utils/templateSearch";
import { TemplateChoice } from "./TemplateChoice";

interface Props {
  kind: RecordKind;
  action: "link" | "unlink";
  ids: ReadonlySet<string>;
  onClose: () => void;
  onDone: (ids: string[]) => void;
}

export function BulkTemplateModal({
  kind,
  action,
  ids,
  onClose,
  onDone,
}: Props) {
  const { t } = useTranslation("customFields");
  const [search, setSearch] = useState("");
  const [chosen, choose] = useState<string>();
  const query = useCustomFieldTemplates({ isFresh: true });
  const active = (query.data ?? []).filter((item) => !item.isArchived);
  const offered = searchTemplates(active, search);
  const selected = offered.find((item) => item.id === chosen);
  const mutation = useBulkTemplate(kind, action);
  const unlink = action === "unlink";
  return (
    <AppModal
      isOpen
      onClose={onClose}
      isLocked={mutation.isPending}
      title={t(unlink ? "bulk.unlink" : "record.link")}
      description={t(`bulk.${kind}`, { count: ids.size })}
      maxW="520px"
      scrollBehavior="inside"
      primaryActionLabel={t(
        unlink ? "record.confirmUnlink.confirm" : "record.linkConfirm",
      )}
      primaryActionIcon={unlink ? <FiUnlink /> : <FiLink />}
      isPrimaryDisabled={!selected}
      isPrimaryLoading={mutation.isPending}
      onPrimaryAction={() => {
        if (!selected) return;
        mutation.mutate(
          { input: selected.id, ids: [...ids] },
          {
            onSuccess: (_, submitted) => {
              onDone(submitted.ids);
              onClose();
            },
          },
        );
      }}
    >
      <Stack gap="3" inert={mutation.isPending}>
        <FilterBar
          searchValue={search}
          onSearchChange={setSearch}
          searchPlaceholder={t("record.search")}
        />
        {query.isPending ? (
          <Text>{t("bulk.loading")}</Text>
        ) : query.isError ? (
          <Button variant="outline" onClick={() => void query.refetch()}>
            {t("loadError.retry")}
          </Button>
        ) : offered.length ? (
          offered.map((template) => (
            <TemplateChoice
              key={template.id}
              template={template}
              selected={chosen === template.id}
              full={false}
              onToggle={() =>
                choose(chosen === template.id ? undefined : template.id)
              }
            />
          ))
        ) : (
          <Text fontSize="sm" color="text.muted">
            {t(active.length ? "panel.noResults" : "panel.empty.title")}
          </Text>
        )}
        {unlink ? (
          <Text fontSize="sm" color="text.secondary">
            {t("record.confirmUnlink.description")}
          </Text>
        ) : null}
      </Stack>
    </AppModal>
  );
}
