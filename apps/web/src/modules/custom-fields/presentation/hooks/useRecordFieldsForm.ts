import { useMemo, useState } from "react";
import type {
  CustomFieldValue,
  CustomFieldValues,
  RecordCustomField,
  RecordCustomFields,
  RecordKind,
} from "@/modules/custom-fields/domain/entities/CustomField";
import {
  useRecordCustomFields,
  useRecordCustomFieldsMutations,
} from "@/modules/custom-fields/application/query/useRecordCustomFields";
import {
  type FieldProblem,
  isBlank,
  isSameValue,
  isValidValue,
} from "@/modules/custom-fields/presentation/utils/fieldValue";

const NONE: RecordCustomFields["templates"] = [];

/**
 * The custom fields of a contact or a deal that exists. Linking and unlinking
 * are kept at once; the answers wait for the save of the form around them,
 * which a blank required field does not stop. `null` is a record not created
 * yet.
 */
export function useRecordFieldsForm(kind: RecordKind, recordId: string | null) {
  const { link, unlink, upgrade, hideField, saveValues } =
    useRecordCustomFieldsMutations(kind, recordId);
  const [typed, setTyped] = useState<CustomFieldValues>({});
  const query = useRecordCustomFields(kind, recordId, {
    isTyping: Object.keys(typed).length > 0,
  });
  const [isChecked, setChecked] = useState(false);
  const templates = query.data?.templates ?? NONE;

  const valueOf = (field: RecordCustomField): CustomFieldValue | null =>
    !field.isArchived && field.id in typed
      ? (typed[field.id] ?? null)
      : field.value;
  /** Only of the templates linked now: what was typed in one taken out
   *  meanwhile is not sent. */
  const changes = useMemo(() => {
    const changed: CustomFieldValues = {};
    for (const field of templates.flatMap(({ fields }) => fields)) {
      if (field.isArchived || !(field.id in typed)) continue;
      const value = typed[field.id] ?? null;
      if (!isSameValue(value, field.value))
        changed[field.id] = isBlank(value) ? null : value;
    }
    return changed;
  }, [templates, typed]);
  const hasChanges = Object.keys(changes).length > 0;

  const isInvalid = (field: RecordCustomField) =>
    field.id in changes && !isValidValue(field.type, changes[field.id]);
  const live = templates
    .flatMap(({ fields }) => fields)
    .filter((field) => !field.isArchived);

  /** Refusals are said by the mutation. */
  const save = async (): Promise<"saved" | "unchanged" | "invalid"> => {
    if (!hasChanges) return "unchanged";
    if (live.some(isInvalid)) {
      setChecked(true);
      return "invalid";
    }
    try {
      await saveValues.mutateAsync(changes);
      // What was typed while it was being saved is still to save.
      setTyped((current) =>
        Object.fromEntries(
          Object.entries(current).filter(([id, value]) => value !== typed[id]),
        ),
      );
      setChecked(false);
      return "saved";
    } catch {
      return "invalid";
    }
  };

  return {
    kind,
    templates,
    isLoading: recordId !== null && query.isPending,
    isError: query.isError,
    refetch: () => void query.refetch(),
    /** A required field is blank: said, never enforced here. */
    isMissing: live.some(
      (field) => field.isRequired && isBlank(valueOf(field)),
    ),
    hasChanges,
    isSaving: saveValues.isPending,
    isLinking:
      link.isPending ||
      unlink.isPending ||
      upgrade.isPending ||
      hideField.isPending,
    valueOf,
    errorOf: (field: RecordCustomField): FieldProblem | undefined =>
      isChecked && isInvalid(field) ? "invalid" : undefined,
    change: (fieldId: string, value: CustomFieldValue | null) =>
      setTyped((current) => ({ ...current, [fieldId]: value })),
    /** One by one, in the order picked; a refusal is said by the mutation and
     *  stops the rest, and the answer is `false`. */
    link: async (templateIds: string[]) => {
      try {
        for (const id of templateIds) await link.mutateAsync(id);
        return true;
      } catch {
        return false;
      }
    },
    unlink: (templateId: string, onDone: () => void) =>
      unlink.mutate(templateId, { onSettled: onDone }),
    upgrade: (templateId: string, onDone: () => void) =>
      upgrade.mutate(templateId, { onSettled: onDone }),
    hideField: (templateId: string, fieldId: string, onDone: () => void) =>
      hideField.mutate({ templateId, fieldId }, { onSettled: onDone }),
    save,
  };
}

export type RecordFieldsFormState = ReturnType<typeof useRecordFieldsForm>;
