import type { CustomFieldTemplate } from "../../domain/entities/CustomField";

const normalize = (text: string) =>
  text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().trim();

export function searchTemplates(
  templates: CustomFieldTemplate[],
  search: string,
) {
  const term = normalize(search);
  if (!term) return templates;
  return templates.filter(({ name, description, fields }) =>
    [name, description, ...fields.map((field) => field.label)].some(
      (value) => value && normalize(value).includes(term),
    ),
  );
}
