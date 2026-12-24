import type { CustomField } from "@modules/custom-fields/domain/entity/custom-field-template.entity";
import {
  CustomFieldTemplate,
  type CustomFieldTemplateProps,
} from "@modules/custom-fields/domain/entity/custom-field-template.entity";

export const makeField = (
  overrides: Partial<CustomField> = {},
): CustomField => ({
  id: "field-1",
  label: "Observação",
  type: "TEXT",
  options: [],
  isRequired: false,
  defaultValue: null,
  isDeleted: false,
  ...overrides,
});

export interface TemplateSeed extends Partial<
  Omit<CustomFieldTemplateProps, "fields">
> {
  fields?: Partial<CustomField>[];
}

export const makeTemplate = ({
  fields = [{}],
  ...overrides
}: TemplateSeed = {}): CustomFieldTemplate =>
  new CustomFieldTemplate({
    id: "template-1",
    accountId: "a",
    name: "Dados pessoais",
    description: null,
    appliesToContacts: false,
    appliesToDeals: false,
    isArchived: false,
    version: 1,
    rollout: null,
    updatedAt: new Date("2026-12-24T12:00:00.000Z"),
    fields: fields.map(makeField),
    ...overrides,
  });
