import { useCallback, useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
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
import { useNotify } from "@/shared/hooks/useNotify";
import { useUnsavedChangesGuard } from "@/shared/hooks/useUnsavedChangesGuard";

const AUTOSAVE_DELAY = 1000;

/** Keep the server's field ids without replacing changes made during the request.
 * The response follows the submitted order, but local rows may have moved. */
function withSavedIds(
  current: TemplateDraft,
  sent: TemplateDraft,
  next: TemplateDraft,
): TemplateDraft {
  const rows = new Map(
    sent.fields.map(({ key }, index) => [key, next.fields[index]]),
  );
  return {
    ...current,
    fields: current.fields.map((field) => {
      const saved = rows.get(field.key);
      return saved
        ? {
            ...field,
            id: saved.id,
            savedType: saved.type,
            answerCount: saved.answerCount,
          }
        : field;
    }),
  };
}

export function useTemplateEditor(
  initial: CustomFieldTemplateDetail | null,
  onSaved: (id: string) => void,
  onCreated: ((id: string) => void) | undefined,
  pauseAutosave: boolean,
) {
  const { t } = useTranslation("customFields");
  const { showSuccess } = useNotify();
  const [saved, setSaved] = useState(initial);
  const [base, setBase] = useState<TemplateDraft>(() =>
    initial ? draftOfTemplate(initial) : emptyTemplate(),
  );
  const [draft, setDraft] = useState<TemplateDraft>(base);
  const [errors, setErrors] = useState<TemplateErrors>({});
  const { mutate, isPending } = useSaveCustomFieldTemplate(saved?.id ?? null);
  /** The records a save would leave behind; the save waits for the answer. */
  const [asking, setAsking] = useState<CustomFieldTemplateDetail | null>(null);
  const usage = useReadTemplateUsage();
  const current = useTemplateProgress(saved);
  const isDirty = !isSameTemplate(base, draft);
  const changes = useMemo(() => templateChangesOf(base, draft), [base, draft]);
  const [leaving, setLeaving] = useState<(() => void) | null>(null);
  const requestExit = useCallback(
    (proceed: () => void) => setLeaving((pending) => pending ?? proceed),
    [],
  );
  const [automatic, setAutomatic] = useState(false);
  const [failedDraft, setFailedDraft] = useState<TemplateDraft | null>(null);
  const [autoSaved, setAutoSaved] = useState(false);
  const isSaving = automatic || isPending || usage.isPending;
  const failed = failedDraft === draft;
  const incomplete = hasErrors(templateErrorsOf(draft));
  const canAutosave =
    !pauseAutosave && !incomplete && !failed && !asking && !saved?.isArchived;
  useUnsavedChangesGuard(isDirty || isSaving, requestExit);

  // Wait for the last edit, including changes made during an earlier request.
  // Run navigation only once the unsaved changes guard has been removed.
  useEffect(() => {
    if (leaving && !isDirty && !isSaving) {
      setLeaving(null);
      leaving();
    }
  }, [isDirty, isSaving, leaving]);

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
          ? fields.map((each) =>
              each.key === field.key
                ? {
                    ...field,
                    id: each.id,
                    savedType: each.savedType,
                    answerCount: each.answerCount,
                  }
                : each,
            )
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

  /** What the API answered takes the place of what was read. */
  const adopt = (template: CustomFieldTemplateDetail) => {
    const next = draftOfTemplate(template);
    setSaved(template);
    setBase(next);
    setDraft(next);
  };

  const send = useCallback(
    (applyToLinked: boolean, background = false) => {
      setAutomatic(background);
      const input = toTemplateInput(draft);
      mutate(
        saved ? { ...input, updatedAt: saved.updatedAt, applyToLinked } : input,
        {
          onError: () => {
            setFailedDraft(draft);
            setLeaving(null);
          },
          onSuccess: (template) => {
            setFailedDraft(null);
            if (background) {
              const next = draftOfTemplate(template);
              setSaved(template);
              setBase(withSavedIds(draft, draft, next));
              setDraft((current) => withSavedIds(current, draft, next));
              setAutoSaved(true);
              if (!saved) onCreated?.(template.id);
              return;
            }
            showSuccess(
              t(
                template.rollout === "RUNNING"
                  ? "editor.savedRollout"
                  : saved
                    ? "editor.saved"
                    : "editor.created",
              ),
            );
            // How far it got on the records that have it is told here.
            if (template.rollout) adopt(template);
            else onSaved(template.id);
          },
          onSettled: () => {
            setAsking(null);
            setAutomatic(false);
          },
        },
      );
    },
    [draft, mutate, onCreated, onSaved, saved, showSuccess, t],
  );

  // Automatic saves update only the template. Updating existing records
  // always needs the explicit scope or "Update all" confirmation.
  useEffect(() => {
    if (!canAutosave || !isDirty || isSaving) return;
    // Flush on in-app navigation instead of waiting for the typing delay.
    if (leaving) return send(false, true);
    if (current?.rollout === "RUNNING") return;
    const timer = window.setTimeout(() => send(false, true), AUTOSAVE_DELAY);
    return () => window.clearTimeout(timer);
  }, [canAutosave, current?.rollout, isDirty, isSaving, leaving, send]);

  const submit = () => {
    if (isSaving || !isDirty) return;
    const found = templateErrorsOf(draft);
    setErrors(found);
    if (hasErrors(found)) return;
    if (!saved || changes.length === 0) return send(false);
    usage.mutate(saved.id, {
      onError: () => setFailedDraft(draft),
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
    isSaving,
    automatic,
    autoSaved,
    failed,
    incomplete,
    confirmDiscard: !isSaving && isDirty && !canAutosave ? leaving : null,
    requestExit,
    keepEditing: () => setLeaving(null),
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
