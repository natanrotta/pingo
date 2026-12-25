import { useRef, useState, type ReactNode } from "react";
import {
  Box,
  Flex,
  Button,
  Icon,
  Separator,
  Stack,
  Text,
} from "@chakra-ui/react";
import { useTranslation } from "react-i18next";
import type {
  CustomField,
  CustomFieldValue,
} from "@/modules/custom-fields/domain/entities/CustomField";
import { FieldsGrid } from "./FieldsGrid";
import {
  displayValue,
  type FieldProblem,
} from "@/modules/custom-fields/presentation/utils/fieldValue";
import { ConfirmDialog } from "@/shared/components/ui/ConfirmDialog";
import { FiUnlink } from "@/shared/components/icons";
import { useEnterOnMount } from "@/shared/lib/motion";

interface Template<F> {
  id: string;
  name: string;
  description: string | null;
  fields: F[];
}

interface TemplateFieldsProps<F> {
  templates: Template<F>[];
  valueOf: (field: F) => CustomFieldValue | null;
  errorOf?: (field: F) => FieldProblem | undefined;
  onChange: (fieldId: string, value: CustomFieldValue | null) => void;
  onUnlink?: (id: string, onDone: () => void) => void;
  unlinkDescription?: string;
  isDisabled?: boolean;
  linkAction?: ReactNode;
  emptyState?: ReactNode;
}

type Field = CustomField & { isArchived?: boolean };

/** Keep the link action mounted as
 * the selection changes, including while linking several templates. */
export function TemplateFields<F extends Field>({
  templates,
  onUnlink,
  unlinkDescription,
  isDisabled,
  linkAction,
  emptyState,
  ...inputs
}: TemplateFieldsProps<F>) {
  const { t } = useTranslation("customFields");
  const [unlinkId, setUnlinkId] = useState<string | null>(null);
  const pending = templates.find(({ id }) => id === unlinkId);
  const close = () => setUnlinkId(null);
  const empty = !templates.length;
  return (
    <Stack gap="4">
      {empty ? (
        emptyState
      ) : (
        <Stack gap="6">
          {templates.map((template) => (
            <TemplateSection
              key={template.id}
              template={template}
              onRequestUnlink={
                onUnlink ? () => setUnlinkId(template.id) : undefined
              }
              isDisabled={isDisabled}
              {...inputs}
            />
          ))}
        </Stack>
      )}
      {linkAction ? (
        <Flex
          align="center"
          justify={
            empty ? (emptyState ? "center" : "space-between") : "flex-end"
          }
          wrap="wrap"
          gap="2"
        >
          {empty && !emptyState ? (
            <Text fontSize="sm" fontWeight="semibold">
              {t("title")}
            </Text>
          ) : null}
          {linkAction}
        </Flex>
      ) : null}
      {onUnlink ? (
        <ConfirmDialog
          isOpen={!!pending}
          onClose={close}
          onConfirm={() => {
            if (pending) onUnlink(pending.id, close);
          }}
          isLoading={isDisabled}
          title={t("record.confirmUnlink.title", { name: pending?.name ?? "" })}
          description={
            unlinkDescription ?? t("record.confirmUnlink.description")
          }
          confirmLabel={t("record.confirmUnlink.confirm")}
        />
      ) : null}
    </Stack>
  );
}

function TemplateSection<F extends Field>({
  template,
  onRequestUnlink,
  isDisabled,
  valueOf,
  errorOf,
  onChange,
}: Pick<TemplateFieldsProps<F>, "valueOf" | "errorOf" | "onChange"> & {
  template: Template<F>;
  onRequestUnlink?: () => void;
  isDisabled?: boolean;
}) {
  const { t } = useTranslation("customFields");
  const section = useRef<HTMLElement>(null);
  useEnterOnMount(section, { y: 6 });
  const live = template.fields.filter((field) => !field.isArchived);
  const archived = template.fields.filter((field) => field.isArchived);
  return (
    <Box
      as="section"
      display="flex"
      flexDirection="column"
      ref={section}
      gap="4"
      aria-label={template.name}
      data-cy="custom-template-card"
    >
      <Stack gap="1">
        <Flex align="center" gap="3">
          <Text
            as="h3"
            fontSize="sm"
            fontWeight="semibold"
            color="text.primary"
            minW="0"
            overflowWrap="anywhere"
          >
            {template.name}
          </Text>
          <Separator flex="1" minW="3" borderColor="border.subtle" />
          {onRequestUnlink ? (
            <Button
              type="button"
              aria-label={t("record.unlink", { name: template.name })}
              variant="ghost"
              color="text.muted"
              size="xs"
              me="-2"
              px="2"
              flexShrink={0}
              _hover={{ color: "status.error.fg", bg: "bg.hover" }}
              disabled={isDisabled}
              onClick={onRequestUnlink}
            >
              <Icon boxSize="3.5" aria-hidden>
                <FiUnlink />
              </Icon>
              {t("record.confirmUnlink.confirm")}
            </Button>
          ) : null}
        </Flex>
        {template.description ? (
          <Text fontSize="sm" color="text.secondary" overflowWrap="anywhere">
            {template.description}
          </Text>
        ) : null}
      </Stack>
      <FieldsGrid
        fields={live}
        valueOf={valueOf}
        errorOf={errorOf}
        onChange={onChange}
      />
      {archived.length > 0 ? (
        <Stack gap="1" fontSize="xs" color="text.muted">
          <Text>{t("fields.archived")}</Text>
          {archived.map((field) => {
            const value = valueOf(field);
            return (
              <Text key={field.id} color="text.secondary" lineClamp={3}>
                {field.label}:{" "}
                {value === null ? "" : displayValue(field, value)}
              </Text>
            );
          })}
        </Stack>
      ) : null}
    </Box>
  );
}
