import { lazy, startTransition, Suspense, useState } from "react";
import { Button, Flex, Skeleton, Stack, Text } from "@chakra-ui/react";
import { useTranslation } from "react-i18next";
import { MAX_CUSTOM_TEMPLATES_PER_RECORD } from "@pingo/shared-types";
import { useCustomFieldTemplates } from "@/modules/custom-fields/application/query/useCustomFieldTemplates";
import type { RecordKind } from "@/modules/custom-fields/domain/entities/CustomField";
import { searchTemplates } from "../utils/templateSearch";
import {
  FiLink,
  FiPlus,
  FiUsers,
  FiBriefcase,
} from "@/shared/components/icons";
import { EmptyState } from "@/shared/components/ui/EmptyState";
import { AppModal } from "@/shared/components/ui/AppModal";
import { FilterBar } from "@/shared/components/ui/FilterBar";
import { ToneTile } from "@/shared/components/ui/ToneTile";
import { TemplateChoice } from "./TemplateChoice";

const TemplateEditor = lazy(async () => {
  const module = await import("./TemplateEditor");
  return { default: module.TemplateEditor };
});

interface LinkTemplateModalProps {
  kind: RecordKind;
  linkedIds: string[];
  isOpen: boolean;
  isLoading: boolean;
  onClose: () => void;
  onLink: (templateIds: string[]) => void;
}

export function LinkTemplateModal({
  kind,
  linkedIds,
  isOpen,
  isLoading,
  onClose,
  onLink,
}: LinkTemplateModalProps) {
  const { t } = useTranslation("customFields");
  const [creating, setCreating] = useState(false);
  // Keep the current dialog visible until the editor is ready.
  const openEditor = () => startTransition(() => setCreating(true));
  const [search, setSearch] = useState("");
  const [chosen, setChosen] = useState<string[]>([]);
  const query = useCustomFieldTemplates({ enabled: isOpen, isFresh: true });
  const usable = (query.data ?? []).filter((item) => !item.isArchived);
  const available = usable.filter((item) => !linkedIds.includes(item.id));
  // After a partial failure only retry selections that are still available.
  const picked = chosen.filter((id) =>
    available.some((item) => item.id === id),
  );
  const free = MAX_CUSTOM_TEMPLATES_PER_RECORD - linkedIds.length;
  const isFull = picked.length >= free;
  const offered = searchTemplates(available, search);
  const toggle = (id: string) =>
    setChosen((current) =>
      current.includes(id)
        ? current.filter((each) => each !== id)
        : [...current, id],
    );

  const empty = query.isSuccess && available.length === 0;
  const createFirst = empty && !isFull && !isLoading;
  const selection = (
    <AppModal
      isOpen={isOpen}
      onClose={onClose}
      title={t("record.link")}
      titleIcon={
        <ToneTile icon={kind === "deal" ? FiBriefcase : FiUsers} tone="info" />
      }
      description={t(`record.linkHint.${kind}`)}
      size="md"
      maxW="560px"
      scrollBehavior="inside"
      isLocked={isLoading}
      primaryActionLabel={
        empty
          ? createFirst
            ? t("record.create")
            : undefined
          : picked.length > 1
            ? t("record.linkSome", { count: picked.length })
            : t("record.linkConfirm")
      }
      primaryActionIcon={
        createFirst ? <FiPlus aria-hidden /> : <FiLink aria-hidden />
      }
      isPrimaryDisabled={
        !createFirst && (!picked.length || picked.length > free)
      }
      isPrimaryLoading={isLoading}
      onPrimaryAction={() => (createFirst ? openEditor() : onLink(picked))}
    >
      <Stack gap="3" inert={isLoading}>
        {!empty ? (
          <>
            {available.length > 0 || search ? (
              <FilterBar
                searchValue={search}
                onSearchChange={setSearch}
                searchPlaceholder={t("record.search")}
              />
            ) : null}
            <Flex align="center" justify="space-between" gap="2" wrap="wrap">
              <Text fontSize="xs" color="text.muted" aria-live="polite">
                {t("record.slots", {
                  free: Math.max(0, free - picked.length),
                  total: MAX_CUSTOM_TEMPLATES_PER_RECORD,
                })}
              </Text>
              <Button
                variant="ghost"
                size="xs"
                color="text.brand"
                disabled={isFull || query.isPending}
                onClick={openEditor}
              >
                <FiPlus aria-hidden />
                {t("record.create")}
              </Button>
            </Flex>
          </>
        ) : null}
        {query.isPending ? (
          <Stack gap="2" aria-hidden>
            <Skeleton h="14" />
            <Skeleton h="14" />
          </Stack>
        ) : query.isError ? (
          <Stack align="center" py="5">
            <Text fontSize="sm" color="text.secondary">
              {t("loadError.title")}
            </Text>
            <Button
              size="sm"
              variant="outline"
              onClick={() => void query.refetch()}
            >
              {t("loadError.retry")}
            </Button>
          </Stack>
        ) : empty ? (
          <EmptyState
            size="sm"
            icon={FiLink}
            title={t(usable.length ? "record.noneToLink" : "panel.empty.title")}
            description={t("record.createHint")}
          />
        ) : !offered.length ? (
          <Text py="6" fontSize="sm" color="text.muted" textAlign="center">
            {t("panel.noResults")}
          </Text>
        ) : (
          <Stack gap="2" role="group" aria-label={t("record.templates")}>
            {offered.map((template) => (
              <TemplateChoice
                key={template.id}
                template={template}
                selected={picked.includes(template.id)}
                full={isFull}
                onToggle={() => toggle(template.id)}
              />
            ))}
          </Stack>
        )}
      </Stack>
    </AppModal>
  );

  return (
    <Suspense fallback={selection}>
      {creating ? (
        <TemplateEditor
          template={null}
          onCancel={() => setCreating(false)}
          onSaved={(id) => {
            setSearch("");
            setChosen((current) => [...current, id]);
            setCreating(false);
          }}
        />
      ) : (
        selection
      )}
    </Suspense>
  );
}
