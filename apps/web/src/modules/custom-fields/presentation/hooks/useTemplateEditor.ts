import { useCallback, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router-dom";
import {
  useReadTemplateUsage,
  useSaveCustomFieldTemplate,
  useTemplateProgress,
} from "@/modules/custom-fields/application/query/useCustomFieldTemplates";
import type { CustomFieldTemplateDetail } from "@/modules/custom-fields/domain/entities/CustomField";
import {
  draftOfTemplate,
  emptyTemplate,
  type FieldDraft,
  hasErrors,
  isSameTemplate,
  moveField,
  templateChangesOf,
  type TemplateDraft,
  type TemplateErrors,
  templateErrorsOf,
  toTemplateInput,
} from "@/modules/custom-fields/presentation/utils/templateDraft";
import { templatePath } from "@/modules/custom-fields/presentation/utils/templatePath";
import { useNotify } from "@/shared/hooks/useNotify";
import { useUnsavedChangesGuard } from "@/shared/hooks/useUnsavedChangesGuard";

const draftOf = (template: CustomFieldTemplateDetail | null) =>
  template ? draftOfTemplate(template) : emptyTemplate();

/**
 * A template being written, new (`null`) or saved, with all its fields: what
 * changes stays here until one save keeps everything. Records that have it keep
 * the version they have: a save that changes what they show first asks whether
 * it goes to them too.
 */
export function useTemplateEditor(
  initial: CustomFieldTemplateDetail | null,
  onCreated?: (id: string) => void,
) {
  const { t } = useTranslation("customFields");
  const { showSuccess } = useNotify();
  const navigate = useNavigate();
  const [saved, setSaved] = useState(initial);
  const [base, setBase] = useState<TemplateDraft>(() => draftOf(initial));
  const [draft, setDraft] = useState<TemplateDraft>(base);
  const [errors, setErrors] = useState<TemplateErrors>({});
  const save = useSaveCustomFieldTemplate(saved?.id ?? null);
  /** The records a save would leave behind; the save waits for the answer. */
  const [asking, setAsking] = useState<CustomFieldTemplateDetail | null>(null);
  const usage = useReadTemplateUsage();
  const current = useTemplateProgress(saved);
  const isDirty = !isSameTemplate(base, draft);
  const changes = useMemo(() => templateChangesOf(base, draft), [base, draft]);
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
    (key: string, step: 1 | -1) =>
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

  /** What the API answered takes the place of what was read. */
  const adopt = (template: CustomFieldTemplateDetail) => {
    const next = draftOfTemplate(template);
    setSaved(template);
    setBase(next);
    setDraft(next);
  };

  const send = (applyToLinked: boolean) => {
    const input = toTemplateInput(draft);
    save.mutate(
      saved ? { ...input, updatedAt: saved.updatedAt, applyToLinked } : input,
      {
        onSuccess: (template) => {
          showSuccess(
            t(
              template.rollout === "RUNNING"
                ? "editor.savedRollout"
                : saved
                  ? "editor.saved"
                  : "editor.created",
            ),
          );
          adopt(template);
          if (saved) return;
          onCreated?.(template.id);
          navigate(templatePath(template.id), { replace: true });
        },
        onSettled: () => setAsking(null),
      },
    );
  };

  const submit = () => {
    const found = templateErrorsOf(draft);
    setErrors(found);
    if (hasErrors(found)) return;
    if (!saved || changes.length === 0) return send(false);
    usage.mutate(saved.id, {
      onSuccess: (now) =>
        now.contactCount + now.dealCount > 0 ? setAsking(now) : send(false),
    });
  };

  /** After an action other than a save (reactivated, taken to everyone). What
   *  is being typed stays, and is still checked against what it was written
   *  over: the save of somebody else is not lost. */
  const refresh = (template: CustomFieldTemplateDetail) => {
    if (isDirty && saved) setSaved({ ...template, updatedAt: saved.updatedAt });
    else adopt(template);
  };

  return {
    /** What was last saved; `null` for a new one. */
    saved,
    /** The same, with how far its changes got on the records that have it. */
    current,
    /** What a save changes in what the records show. */
    changes,
    /** Set while the save waits for where it goes: `send` with the answer. */
    asking,
    stopAsking: () => setAsking(null),
    send,
    refresh,
    draft,
    errors,
    isDirty,
    isSaving: save.isPending || usage.isPending,
    change: (changes: Partial<Omit<TemplateDraft, "fields">>) =>
      setDraft((current) => ({ ...current, ...changes })),
    putField,
    moveFieldBy,
    removeField,
    submit,
  };
}

export type TemplateEditorState = ReturnType<typeof useTemplateEditor>;
