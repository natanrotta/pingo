import { useState } from "react";
import {
  Box,
  Button,
  Flex,
  Icon,
  IconButton,
  Stack,
  Text,
} from "@chakra-ui/react";
import { useTranslation } from "react-i18next";
import {
  MAX_CUSTOM_TEMPLATES_PER_RECORD,
  PIPELINE_WEBHOOK_LIMITS,
} from "@pingo/shared-types";
import type { RecordKind } from "@/modules/custom-fields";
import {
  nextFreeField,
  type WebhookDraftProblems,
  type WebhookRow,
} from "@/modules/pipeline/presentation/utils/pipelineWebhooks";
import {
  findCustomField,
  isCustomTarget,
  suggestedKey,
  targetKey,
} from "@/modules/pipeline/presentation/utils/webhookFields";
import { FiArrowRight, FiPlus, FiTrash2 } from "@/shared/components/icons";
import { FormField } from "@/shared/components/forms/FormField";
import {
  WebhookFieldPicker,
  type WebhookTemplates,
} from "./WebhookFieldPicker";

const CONTACT_ONLY: readonly RecordKind[] = ["contact"];
const BOTH: readonly RecordKind[] = ["contact", "deal"];

interface WebhookMappingProps {
  /** Only the lines of what the webhook makes. */
  rows: WebhookRow[];
  isDeal: boolean;
  templates: WebhookTemplates;
  /** Null until a save was tried. */
  problems: WebhookDraftProblems | null;
  /** A line is added, changed or taken out of the draft's. */
  onChange: (update: (rows: WebhookRow[]) => WebhookRow[]) => void;
}

/** From each JSON key to the field it fills in Pingo. */
export function WebhookMapping({
  rows,
  isDeal,
  templates,
  problems,
  onChange,
}: WebhookMappingProps) {
  const { t } = useTranslation("pipeline");
  const [openRow, setOpenRow] = useState<number | null>(null);
  const customs = rows.filter(
    (row) => row.target && isCustomTarget(row.target),
  );
  const free = nextFreeField(rows);
  const hasTemplates = Boolean(
    templates.list?.some((item) => !item.isArchived && item.fields.length > 0),
  );
  const canAdd =
    free !== null ||
    (hasTemplates && customs.length < PIPELINE_WEBHOOK_LIMITS.customFieldsMax);

  const setRow = (rowId: number, patch: Partial<WebhookRow>) =>
    onChange((current) =>
      current.map((row) => (row.rowId === rowId ? { ...row, ...patch } : row)),
    );
  const addRow = () =>
    onChange((current) => {
      const rowId = Math.max(-1, ...current.map((row) => row.rowId)) + 1;
      return [
        ...current,
        { rowId, key: "", target: free ? { field: free } : null },
      ];
    });

  const errorOf = (row: WebhookRow): string | undefined => {
    if (!problems) return undefined;
    if (problems.targetRowIds.includes(row.rowId)) {
      return t(
        row.target
          ? "webhooks.form.errors.gone"
          : "webhooks.form.errors.target",
      );
    }
    return undefined;
  };
  const keySuggestedFor = (label: string, { rowId }: WebhookRow): string =>
    suggestedKey(
      label,
      rows.filter((row) => row.rowId !== rowId).map((row) => row.key.trim()),
    );
  /** Not typed by the user: empty, or the one the last field suggested. */
  const isOwnKey = (row: WebhookRow): boolean => {
    const { key, target } = row;
    if (key.trim() === "") return true;
    const found =
      target && isCustomTarget(target)
        ? findCustomField(templates.list, target)
        : undefined;
    return (
      found !== undefined && key === keySuggestedFor(found.field.label, row)
    );
  };
  const isArchived = (row: WebhookRow): boolean =>
    Boolean(
      row.target &&
      isCustomTarget(row.target) &&
      findCustomField(templates.list, row.target)?.template.isArchived,
    );

  return (
    <Stack gap="2">
      <Flex align="baseline" gap="2" wrap="wrap">
        <Text fontSize="sm" fontWeight="medium" color="text.secondary">
          {t("webhooks.form.mapping")}
        </Text>
        <Text fontSize="xs" color="text.muted">
          {t("webhooks.form.mappingHint")}
        </Text>
      </Flex>
      {rows.map((row, index) => {
        const n = String(index + 1);
        const error = errorOf(row);
        return (
          <Flex
            key={row.rowId}
            align="flex-start"
            gap="2"
            data-cy="pipeline-webhook-row"
          >
            <Box flex="2" minW={0}>
              <FormField
                aria-label={t("webhooks.form.keyLabel", { n })}
                value={row.key}
                onChange={(key) => setRow(row.rowId, { key })}
                textStyle="mono"
                fontSize="sm"
                maxLength={PIPELINE_WEBHOOK_LIMITS.keyMax}
                error={
                  problems?.rowIds.includes(row.rowId)
                    ? t("webhooks.form.errors.key")
                    : undefined
                }
                data-cy="pipeline-webhook-key"
              />
            </Box>
            <Flex h="10" align="center" flexShrink={0}>
              <Icon boxSize="3.5" color="text.muted" aria-hidden>
                <FiArrowRight />
              </Icon>
            </Flex>
            <Stack flex="3" minW={0} gap="1">
              <WebhookFieldPicker
                label={t("webhooks.form.fieldLabel", { n })}
                value={row.target}
                used={
                  new Set(
                    rows.flatMap((other) =>
                      other.rowId !== row.rowId && other.target
                        ? [targetKey(other.target)]
                        : [],
                    ),
                  )
                }
                kinds={isDeal ? BOTH : CONTACT_ONLY}
                templates={templates}
                open={openRow === row.rowId}
                onOpenChange={(open) => setOpenRow(open ? row.rowId : null)}
                isInvalid={Boolean(error)}
                onChange={(target, label) =>
                  setRow(row.rowId, {
                    target,
                    ...(isCustomTarget(target) && isOwnKey(row)
                      ? { key: keySuggestedFor(label, row) }
                      : {}),
                  })
                }
              />
              {error ? (
                <Text fontSize="xs" color="status.error.fg" role="alert">
                  {error}
                </Text>
              ) : isArchived(row) ? (
                <Text fontSize="xs" color="status.warning.fg">
                  {t("webhooks.form.archived")}
                </Text>
              ) : null}
            </Stack>
            <Flex h="10" align="center" flexShrink={0}>
              <IconButton
                aria-label={t("webhooks.form.removeRow", { n })}
                variant="ghost"
                size="sm"
                color="text.muted"
                disabled={rows.length === 1}
                onClick={() =>
                  onChange((current) =>
                    current.filter((other) => other.rowId !== row.rowId),
                  )
                }
                data-cy="pipeline-webhook-remove-row"
              >
                <FiTrash2 />
              </IconButton>
            </Flex>
          </Flex>
        );
      })}
      {canAdd ? (
        <Button
          alignSelf="flex-start"
          size="xs"
          variant="ghost"
          onClick={addRow}
          data-cy="pipeline-webhook-add-row"
        >
          <FiPlus aria-hidden />
          {t("webhooks.form.addRow")}
        </Button>
      ) : null}
      {customs.length > 0 ? (
        <Text fontSize="xs" color="text.muted">
          {t("webhooks.form.customHint")}
        </Text>
      ) : null}
      {problems?.fields ? (
        <Text fontSize="xs" color="status.error.fg" role="alert">
          {t(problems.fields, { max: MAX_CUSTOM_TEMPLATES_PER_RECORD })}
        </Text>
      ) : null}
    </Stack>
  );
}
