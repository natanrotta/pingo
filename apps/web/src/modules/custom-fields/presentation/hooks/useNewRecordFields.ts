import { useMemo, useState } from "react";
import type {
  CustomField,
  CustomFieldTemplate,
  CustomFieldValue,
  CustomFieldValues,
  NewRecordCustomFields,
  RecordKind,
} from "@/modules/custom-fields/domain/entities/CustomField";
import { useCustomFieldTemplates } from "@/modules/custom-fields/application/query/useCustomFieldTemplates";
import {
  type FieldProblem,
  isBlank,
  isValidValue,
} from "@/modules/custom-fields/presentation/utils/fieldValue";

const NONE: CustomFieldTemplate[] = [];

/**
 * The custom fields of a contact or a deal being created: the templates that
 * apply to every new one come linked, with their default values, and can be
 * taken out. `read` says what to send, or `"invalid"` once it has shown what
 * is missing.
 */
export function useNewRecordFields(kind: RecordKind, enabled = true) {
  const query = useCustomFieldTemplates({ enabled });
  const { data } = query;
  const all = useMemo(
    () => data?.filter(({ isArchived }) => !isArchived) ?? NONE,
    [data],
  );
  // `null` until the user links or takes out one.
  const [picked, setPicked] = useState<string[] | null>(null);
  const [typed, setTyped] = useState<CustomFieldValues>({});
  const [isChecked, setChecked] = useState(false);

  const templates = useMemo(() => {
    if (picked === null)
      return all.filter((template) =>
        kind === "contact"
          ? template.appliesToContacts
          : template.appliesToDeals,
      );
    return picked.flatMap((id) => all.find((item) => item.id === id) ?? []);
  }, [all, kind, picked]);

  const valueOf = (field: CustomField): CustomFieldValue | null =>
    field.id in typed ? (typed[field.id] ?? null) : field.defaultValue;
  const problemOf = (field: CustomField): FieldProblem | undefined => {
    const value = valueOf(field);
    if (field.isRequired && isBlank(value)) return "required";
    return isValidValue(field.type, value) ? undefined : "invalid";
  };

  const ids = templates.map(({ id }) => id);
  return {
    kind,
    templates,
    /** The account has templates: with none, the form says nothing. */
    hasAny: all.length > 0,
    /** Until the templates are read, what is required cannot be checked. */
    isReady: !enabled || data !== undefined,
    isError: query.isError && data === undefined,
    refetch: () => void query.refetch(),
    valueOf,
    errorOf: (field: CustomField) => (isChecked ? problemOf(field) : undefined),
    change: (fieldId: string, value: CustomFieldValue | null) =>
      setTyped((current) => ({ ...current, [fieldId]: value })),
    link: (templateIds: string[]) => setPicked([...ids, ...templateIds]),
    unlink: (templateId: string) =>
      setPicked(ids.filter((id) => id !== templateId)),
    read: (): NewRecordCustomFields | "invalid" | undefined => {
      // With no template, there is nothing to say.
      if (all.length === 0) return undefined;
      const fields = templates.flatMap((template) => template.fields);
      if (fields.some(problemOf)) {
        setChecked(true);
        return "invalid";
      }
      return {
        templateIds: ids,
        values: Object.fromEntries(
          fields.flatMap((field) => {
            const value = valueOf(field);
            return isBlank(value) ? [] : [[field.id, value]];
          }),
        ),
      };
    },
  };
}

export type NewRecordFieldsState = ReturnType<typeof useNewRecordFields>;
