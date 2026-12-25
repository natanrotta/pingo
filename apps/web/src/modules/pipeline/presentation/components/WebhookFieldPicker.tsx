import { useState } from "react";
import { Box, Button, Flex, Stack, Text } from "@chakra-ui/react";
import { useTranslation } from "react-i18next";
import { PIPELINE_WEBHOOK_FIELDS } from "@pingo/shared-types";
import type { CustomFieldTemplate, RecordKind } from "@/modules/custom-fields";
import {
  matchesSearch,
  targetKey,
  type WebhookTarget,
} from "@/modules/pipeline/presentation/utils/webhookFields";
import { FiCheck } from "@/shared/components/icons";
import { FilterBar } from "@/shared/components/ui/FilterBar";
import { PickerField, PickerOption } from "./PickerField";
import { WebhookFieldLabel } from "./WebhookFieldLabel";

export interface WebhookTemplates {
  /** Undefined while they load. */
  list: CustomFieldTemplate[] | undefined;
  isError: boolean;
  onRetry: () => void;
}

interface WebhookFieldPickerProps {
  label: string;
  value: WebhookTarget | null;
  /** The keys of the targets other lines fill. */
  used: ReadonlySet<string>;
  /** Whose custom fields are offered. */
  kinds: readonly RecordKind[];
  templates: WebhookTemplates;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  isInvalid: boolean;
  onChange: (target: WebhookTarget, label: string) => void;
}

/** What a JSON key fills: the contact's own fields, then the custom ones by
 *  model, of the contact and of the deal. */
export function WebhookFieldPicker({
  label,
  value,
  used,
  kinds,
  templates,
  open,
  onOpenChange,
  isInvalid,
  onChange,
}: WebhookFieldPickerProps) {
  const { t } = useTranslation("pipeline");
  const [search, setSearch] = useState("");
  const offered = (templates.list ?? []).filter(
    (template) => !template.isArchived && template.fields.length > 0,
  );
  const groups: {
    id: string;
    title: string;
    options: { target: WebhookTarget; name: string }[];
  }[] = [
    {
      id: "basic",
      title: t("webhooks.records.contact"),
      options: PIPELINE_WEBHOOK_FIELDS.map((field) => ({
        target: { field },
        name: t(`webhooks.fields.${field}`),
      })),
    },
    ...kinds.flatMap((kind) =>
      offered.map((template) => ({
        id: `${kind}:${template.id}`,
        title: `${t(`webhooks.records.${kind}`)} · ${template.name}`,
        options: template.fields.map((field) => ({
          target: { kind, templateId: template.id, fieldId: field.id },
          name: field.label,
        })),
      })),
    ),
  ];
  const shown = groups
    .map((group) => ({
      ...group,
      options: group.options.filter(({ name }) =>
        matchesSearch(search, name, group.title),
      ),
    }))
    .filter((group) => group.options.length > 0);
  const selected = value ? targetKey(value) : null;
  const setOpen = (next: boolean) => {
    onOpenChange(next);
    if (!next) setSearch("");
  };

  return (
    <PickerField
      label={label}
      isLabelHidden
      open={open}
      onOpenChange={setOpen}
      isInvalid={isInvalid}
      value={
        value ? (
          <WebhookFieldLabel target={value} templates={templates.list} />
        ) : (
          <Text fontSize="sm" color="text.muted">
            {t("webhooks.form.fieldPlaceholder")}
          </Text>
        )
      }
      data-cy="pipeline-webhook-field"
    >
      {offered.length > 0 ? (
        <Box p="2.5" borderBottomWidth="1px" borderColor="border.subtle">
          <FilterBar
            size="sm"
            searchValue={search}
            onSearchChange={setSearch}
            searchPlaceholder={t("webhooks.form.fieldSearch")}
          />
        </Box>
      ) : null}
      <Stack
        role="listbox"
        aria-label={label}
        gap="2"
        p="1.5"
        maxH="280px"
        overflowY="auto"
        data-cy="pipeline-webhook-field-options"
      >
        {shown.map((group) => (
          <Stack key={group.id} role="group" aria-label={group.title} gap="0.5">
            <Text
              fontSize="xs"
              fontWeight="medium"
              color="text.muted"
              px="3"
              pt="1.5"
              truncate
            >
              {group.title}
            </Text>
            {group.options.map(({ target, name }) => {
              const key = targetKey(target);
              const isUsed = used.has(key);
              return (
                <PickerOption
                  key={key}
                  isSelected={key === selected}
                  isDisabled={isUsed}
                  onSelect={() => {
                    onChange(target, name);
                    setOpen(false);
                  }}
                >
                  <Box flex="1" minW={0} opacity={isUsed ? 0.55 : 1}>
                    <WebhookFieldLabel
                      target={target}
                      templates={templates.list}
                      isPlain
                    />
                  </Box>
                  {isUsed ? (
                    <Text fontSize="xs" color="text.muted" flexShrink={0}>
                      {t("webhooks.form.inUse")}
                    </Text>
                  ) : key === selected ? (
                    <FiCheck aria-hidden />
                  ) : null}
                </PickerOption>
              );
            })}
          </Stack>
        ))}
        {shown.length === 0 ? (
          <Text px="3" py="4" fontSize="sm" color="text.muted">
            {t("webhooks.form.noFields")}
          </Text>
        ) : null}
        {templates.isError ? (
          <Flex align="center" justify="space-between" gap="2" px="3" py="1">
            <Text fontSize="xs" color="text.muted">
              {t("webhooks.form.fieldsFailed")}
            </Text>
            <Button size="xs" variant="ghost" onClick={templates.onRetry}>
              {t("error.retry")}
            </Button>
          </Flex>
        ) : templates.list && offered.length === 0 ? (
          <Text px="3" py="1" fontSize="xs" color="text.muted">
            {t("webhooks.form.noTemplates")}
          </Text>
        ) : null}
      </Stack>
    </PickerField>
  );
}
