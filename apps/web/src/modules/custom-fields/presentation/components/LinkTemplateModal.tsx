import { useMemo, useState } from "react";
import {
  Box,
  Button,
  chakra,
  Flex,
  Icon,
  Skeleton,
  Stack,
  Text,
} from "@chakra-ui/react";
import { useTranslation } from "react-i18next";
import { Link as RouterLink } from "react-router-dom";
import { MAX_CUSTOM_TEMPLATES_PER_RECORD } from "@pingo/shared-types";
import { useCustomFieldTemplates } from "@/modules/custom-fields/application/query/useCustomFieldTemplates";
import type { RecordKind } from "@/modules/custom-fields/domain/entities/CustomField";
import { useCanManageTemplates } from "@/modules/custom-fields/presentation/hooks/useCanManageTemplates";
import { templatePath } from "@/modules/custom-fields/presentation/utils/templatePath";
import { FiCheck, FiListOrdered, FiPlus, FiX } from "@/shared/components/icons";
import { AppModal } from "@/shared/components/ui/AppModal";
import { FilterBar } from "@/shared/components/ui/FilterBar";
import { ToneTile } from "@/shared/components/ui/ToneTile";

interface LinkTemplateModalProps {
  kind: RecordKind;
  linkedIds: string[];
  isOpen: boolean;
  isLoading: boolean;
  onClose: () => void;
  onLink: (templateIds: string[]) => void;
}

/** The account's templates the record does not have yet, to search, pick (up
 *  to the free slots) and link at once. */
export function LinkTemplateModal({
  kind,
  linkedIds,
  isOpen,
  isLoading,
  onClose,
  onLink,
}: LinkTemplateModalProps) {
  const { t } = useTranslation("customFields");
  const canManage = useCanManageTemplates();
  const [search, setSearch] = useState("");
  const [chosen, setChosen] = useState<string[]>([]);
  // One made in the other tab is here when the user comes back.
  const query = useCustomFieldTemplates({ enabled: isOpen, isFresh: true });
  // One linked already (another after it was refused) is no longer to link.
  const picked = chosen.filter((id) => !linkedIds.includes(id));
  const free = MAX_CUSTOM_TEMPLATES_PER_RECORD - linkedIds.length;
  const isFull = picked.length >= free;

  const offered = useMemo(() => {
    const term = search.trim().toLowerCase();
    return (query.data ?? []).filter(
      ({ id, name, isArchived }) =>
        !isArchived &&
        !linkedIds.includes(id) &&
        name.toLowerCase().includes(term),
    );
  }, [linkedIds, query.data, search]);

  const toggle = (id: string) =>
    setChosen((current) =>
      current.includes(id)
        ? current.filter((each) => each !== id)
        : [...current, id],
    );

  return (
    <AppModal
      isOpen={isOpen}
      onClose={onClose}
      title={t("record.link")}
      description={t(`record.linkHint.${kind}`)}
      size="lg"
      scrollBehavior="inside"
      isLocked={isLoading}
      cancelActionIcon={<FiX aria-hidden />}
      primaryActionLabel={
        picked.length > 1
          ? t("record.linkSome", { count: picked.length })
          : t("record.linkConfirm")
      }
      primaryActionIcon={<FiCheck aria-hidden />}
      isPrimaryDisabled={picked.length === 0}
      isPrimaryLoading={isLoading}
      onPrimaryAction={() => onLink(picked)}
      footerLeft={
        <Flex align="center" gap="3" wrap="wrap">
          {canManage ? (
            <Button asChild variant="ghost" size="sm" color="text.brand">
              {/* In another tab: what is being typed here stays. */}
              <RouterLink
                to={templatePath(null)}
                target="_blank"
                rel="noreferrer"
              >
                <FiPlus aria-hidden />
                {t("record.create")}
              </RouterLink>
            </Button>
          ) : null}
          <Text fontSize="sm" color="text.muted">
            {t("record.slots", {
              free: free - picked.length,
              total: MAX_CUSTOM_TEMPLATES_PER_RECORD,
            })}
          </Text>
        </Flex>
      }
    >
      <Stack gap="3">
        <FilterBar
          searchValue={search}
          onSearchChange={setSearch}
          searchPlaceholder={t("record.search")}
          searchLabel={t("record.search")}
        />
        {query.isPending ? (
          <Stack gap="2" aria-hidden>
            <Skeleton h="14" borderRadius="lg" />
            <Skeleton h="14" borderRadius="lg" />
            <Skeleton h="14" borderRadius="lg" />
          </Stack>
        ) : offered.length === 0 ? (
          <Text py="6" fontSize="sm" color="text.muted" textAlign="center">
            {t(query.isError ? "loadError.title" : "record.noneToLink")}
          </Text>
        ) : (
          <Stack gap="1" role="group" aria-label={t("record.templates")}>
            {offered.map((template) => {
              const isPicked = picked.includes(template.id);
              return (
                <chakra.button
                  key={template.id}
                  type="button"
                  role="checkbox"
                  aria-checked={isPicked}
                  aria-label={template.name}
                  disabled={isFull && !isPicked}
                  onClick={() => toggle(template.id)}
                  display="flex"
                  alignItems="center"
                  gap="3"
                  w="full"
                  px="2.5"
                  py="2.5"
                  borderRadius="lg"
                  textAlign="start"
                  bg={isPicked ? "bg.brand.subtle" : undefined}
                  _hover={{ bg: isPicked ? "bg.brand.subtle" : "bg.hover" }}
                  _focusVisible={{
                    outline: "none",
                    boxShadow: "input-focus",
                  }}
                  _disabled={{ opacity: 0.5, cursor: "not-allowed" }}
                >
                  <ToneTile icon={FiListOrdered} tone="neutral" />
                  <Box flex="1" minW={0}>
                    <Flex align="baseline" gap="2">
                      <Text
                        fontSize="sm"
                        fontWeight="500"
                        color="text.primary"
                        truncate
                      >
                        {template.name}
                      </Text>
                      <Text fontSize="xs" color="text.muted" flexShrink={0}>
                        {t("fields.count", { count: template.fields.length })}
                      </Text>
                    </Flex>
                    {template.description ? (
                      <Text fontSize="xs" color="text.secondary" truncate>
                        {template.description}
                      </Text>
                    ) : null}
                  </Box>
                  {isPicked ? (
                    <Icon boxSize="4" color="text.brand" aria-hidden>
                      <FiCheck />
                    </Icon>
                  ) : null}
                </chakra.button>
              );
            })}
          </Stack>
        )}
      </Stack>
    </AppModal>
  );
}
