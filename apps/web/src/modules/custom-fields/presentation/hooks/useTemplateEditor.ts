import { useCallback, useState } from "react";
import { useTranslation } from "react-i18next";
import { useSaveCustomFieldTemplate } from "@/modules/custom-fields/application/query/useCustomFieldTemplates";
import type { CustomFieldTemplateDetail } from "@/modules/custom-fields/domain/entities/CustomField";
import {
  draftOfTemplate,
  emptyTemplate,
  type FieldDraft,
  hasErrors,
  isSameTemplate,
  moveField,
  type TemplateDraft,
  type TemplateErrors,
  templateErrorsOf,
  toTemplateInput,
} from "@/modules/custom-fields/presentation/utils/templateDraft";
import { useNotify } from "@/shared/hooks/useNotify";
import { useUnsavedChangesGuard } from "@/shared/hooks/useUnsavedChangesGuard";

/**
 * A template being written, new (`null`) or saved, with all its fields: what
 * changes stays here until one save keeps everything.
 */
export function useTemplateEditor(
  saved: CustomFieldTemplateDetail | null,
  onSaved: (id: string) => void,
) {
  const { t } = useTranslation("customFields");
  const { showSuccess } = useNotify();
  const [base] = useState<TemplateDraft>(() =>
    saved ? draftOfTemplate(saved) : emptyTemplate(),
  );
  const [draft, setDraft] = useState<TemplateDraft>(base);
  const [errors, setErrors] = useState<TemplateErrors>({});
  const save = useSaveCustomFieldTemplate(saved?.id ?? null);
  const isDirty = !isSameTemplate(base, draft);
  useUnsavedChangesGuard(isDirty);

  const setFields = useCallback(
    (update: (fields: FieldDraft[]) => FieldDraft[]) =>
      setDraft((current) => ({ ...current, fields: update(current.fields) })),
    [],
  );
  /** The field in its place, or at the end when it is new. */
  const putField = useCallback(
    (field: FieldDraft) => {
      setErrors(({ fields: _, ...rest }) => rest);
      setFields((fields) =>
        fields.some(({ key }) => key === field.key)
          ? fields.map((each) => (each.key === field.key ? field : each))
          : [...fields, field],
      );
    },
    [setFields],
  );
  const moveFieldBy = useCallback(
    (key: string, step: number) =>
      setFields((fields) => {
        const from = fields.findIndex((field) => field.key === key);
        return moveField(fields, from, from + step);
      }),
    [setFields],
  );
  const removeField = useCallback(
    (key: string) =>
      setFields((fields) => fields.filter((field) => field.key !== key)),
    [setFields],
  );

  const submit = () => {
    const found = templateErrorsOf(draft);
    setErrors(found);
    if (hasErrors(found)) return;
    const input = toTemplateInput(draft);
    save.mutate(saved ? { ...input, updatedAt: saved.updatedAt } : input, {
      onSuccess: (template) => {
        showSuccess(t(saved ? "editor.saved" : "editor.created"));
        onSaved(template.id);
      },
    });
  };

  return {
    /** What was last saved; `null` for a new one. */
    saved,
    draft,
    errors,
    isDirty,
    isSaving: save.isPending,
    change: (changes: Partial<Omit<TemplateDraft, "fields">>) => {
      if (changes.name?.trim()) setErrors(({ name: _, ...rest }) => rest);
      setDraft((current) => ({ ...current, ...changes }));
    },
    putField,
    moveFieldBy,
    removeField,
    submit,
  };
}

export type TemplateEditorState = ReturnType<typeof useTemplateEditor>;
