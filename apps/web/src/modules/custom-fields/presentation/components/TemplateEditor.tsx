import { useState } from "react";
import { Box, Button, chakra, Grid, Stack } from "@chakra-ui/react";
import { useTranslation } from "react-i18next";
import {
  type CustomFieldType,
  MAX_CUSTOM_FIELDS_PER_TEMPLATE,
} from "@pingo/shared-types";
import type { CustomFieldTemplateDetail } from "@/modules/custom-fields/domain/entities/CustomField";
import { FieldModal } from "@/modules/custom-fields/presentation/components/FieldModal";
import { SaveScopeModal } from "@/modules/custom-fields/presentation/components/SaveScopeModal";
import { TemplateAutoLinkPanel } from "@/modules/custom-fields/presentation/components/TemplateAutoLinkPanel";
import { TemplateFieldsPanel } from "@/modules/custom-fields/presentation/components/TemplateFieldsPanel";
import { TemplateInfoPanel } from "@/modules/custom-fields/presentation/components/TemplateInfoPanel";
import { TemplatePreviewModal } from "@/modules/custom-fields/presentation/components/TemplatePreviewModal";
import { TemplateStatusNotice } from "@/modules/custom-fields/presentation/components/TemplateStatusNotice";
import { useTemplateEditor } from "@/modules/custom-fields/presentation/hooks/useTemplateEditor";
import type { FieldDraft } from "@/modules/custom-fields/presentation/utils/templateDraft";
import { TEMPLATES_PATH } from "@/modules/custom-fields/presentation/utils/templatePath";
import { AppModal } from "@/shared/components/ui/AppModal";
import { FiEye } from "@/shared/components/icons";
import { ConfirmDialog } from "@/shared/components/ui/ConfirmDialog";
import { PageHeader } from "@/shared/components/ui/PageHeader";
import { SaveButton } from "@/shared/components/ui/SaveButton";
import { StatusBadge } from "@/shared/components/ui/StatusBadge";

interface TemplateEditorProps {
  /** `null` for a new one. */
  template: CustomFieldTemplateDetail | null;
  onCancel?: () => void;
  onSaved: (id: string) => void;
}

/** A template of custom fields: its fields, what it is called and what gets
 *  it by itself. Nothing is kept before Salvar. */
export function TemplateEditor({
  template,
  onSaved,
  onCancel,
}: TemplateEditorProps) {
  const { t } = useTranslation("customFields");
  const editor = useTemplateEditor(template, onSaved);
  const { saved, current, draft, isDirty, isSaving } = editor;
  const isArchived = saved?.isArchived ?? false;
  const [isPreviewing, setPreviewing] = useState(false);
  // `field: null` is a new one; the number mounts a fresh modal each time.
  const [editing, setEditing] = useState<{
    type?: CustomFieldType;
    field: FieldDraft | null;
    key: number;
  }>({ field: null, key: 0 });
  const [isFieldOpen, setFieldOpen] = useState(false);
  const [removing, setRemoving] = useState<FieldDraft | null>(null);
  const openField = (field: FieldDraft | null, type?: CustomFieldType) => {
    setEditing(({ key }) => ({ field, type, key: key + 1 }));
    setFieldOpen(true);
  };

  const content = (
    <Grid
      templateColumns={
        onCancel
          ? "minmax(0, 1fr)"
          : { base: "minmax(0, 1fr)", lg: "minmax(0, 1fr) 328px" }
      }
      gap="4"
      alignItems="start"
      maxW="1140px"
      w="full"
      mx="auto"
      pb={onCancel ? 0 : "10"}
      // The saved copy takes the place of the draft: nothing changes under it.
      // An archived one is only to read.
      inert={isSaving || isArchived}
      opacity={isArchived ? 0.6 : undefined}
      data-cy="custom-template-editor"
    >
      <Stack gap="4" minW={0}>
        <TemplateInfoPanel editor={editor} />
        <TemplateFieldsPanel
          editor={editor}
          onAdd={(type) => openField(null, type)}
          onEdit={openField}
          onRemove={(field) =>
            // One nobody answered just leaves the draft.
            field.answerCount > 0
              ? setRemoving(field)
              : editor.removeField(field.key)
          }
        />
      </Stack>
      {!onCancel ? (
        <Box
          position={{ lg: "sticky" }}
          top="calc(var(--page-header-h, 0px) + 16px)"
        >
          <TemplateAutoLinkPanel editor={editor} />
        </Box>
      ) : null}
    </Grid>
  );
  return (
    <>
      {onCancel ? (
        <AppModal
          isOpen
          onClose={onCancel}
          title={t("record.create")}
          description={t("record.createHint")}
          size="lg"
          scrollBehavior="inside"
          isDismissible={!isDirty}
          isLocked={isSaving}
          isPrimaryDisabled={!isDirty}
          isPrimaryLoading={isSaving}
          primaryActionLabel={t("record.createSelect")}
          onPrimaryAction={editor.submit}
        >
          {content}
        </AppModal>
      ) : (
        <>
          <PageHeader
            parent={{ label: t("title"), to: TEMPLATES_PATH }}
            title={draft.name.trim() || t("panel.new")}
            titleAfter={
              saved ? (
                <StatusBadge
                  status={
                    isSaving || isArchived
                      ? "neutral"
                      : isDirty
                        ? "warning"
                        : "success"
                  }
                  label={t(
                    isSaving
                      ? "editor.statusSaving"
                      : isArchived
                        ? "panel.archived"
                        : isDirty
                          ? "editor.statusUnsaved"
                          : "editor.statusSaved",
                  )}
                />
              ) : undefined
            }
            actions={
              <>
                <Button
                  size="sm"
                  variant="outline"
                  aria-label={t("editor.preview")}
                  disabled={draft.fields.length === 0}
                  onClick={() => setPreviewing(true)}
                  data-cy="custom-template-preview"
                >
                  <FiEye aria-hidden />
                  <chakra.span hideBelow="sm">
                    {t("editor.preview")}
                  </chakra.span>
                </Button>
                {isArchived ? null : (
                  <SaveButton
                    isDirty={isDirty}
                    isSaving={isSaving}
                    onClick={editor.submit}
                  />
                )}
              </>
            }
          />
          {current ? (
            <Box
              mb="4"
              maxW="1140px"
              w="full"
              mx="auto"
              _empty={{ display: "none" }}
            >
              <TemplateStatusNotice
                template={current}
                onChange={editor.refresh}
              />
            </Box>
          ) : null}
          {content}
        </>
      )}
      {editing.key > 0 ? (
        <FieldModal
          key={editing.key}
          initialType={editing.type}
          field={editing.field}
          remaining={MAX_CUSTOM_FIELDS_PER_TEMPLATE - draft.fields.length}
          isOpen={isFieldOpen}
          onClose={() => setFieldOpen(false)}
          onSubmit={(field) => {
            editor.putField(field);
            setFieldOpen(false);
          }}
        />
      ) : null}
      {editor.asking ? (
        <SaveScopeModal
          template={editor.asking}
          changes={editor.changes}
          isSaving={isSaving}
          onClose={editor.stopAsking}
          onSave={editor.send}
        />
      ) : null}
      <TemplatePreviewModal
        draft={draft}
        isOpen={isPreviewing}
        onClose={() => setPreviewing(false)}
      />
      <ConfirmDialog
        isOpen={removing !== null}
        onClose={() => setRemoving(null)}
        onConfirm={() => {
          if (removing) editor.removeField(removing.key);
          setRemoving(null);
        }}
        title={t("field.removeTitle", { name: removing?.label ?? "" })}
        description={t("field.removeAnswered", {
          count: removing?.answerCount ?? 0,
        })}
        confirmLabel={t("editor.remove")}
      />
    </>
  );
}
