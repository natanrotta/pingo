import type {
  CustomFieldDTO,
  CustomFieldTemplateDetailDTO,
  CustomFieldTemplateDTO,
} from "@pingo/shared-types";

export interface CustomField extends CustomFieldDTO {
  /** Deleted from the template; its answers stay where they were given. */
  isDeleted: boolean;
}

export interface CustomFieldTemplateProps {
  id: string;
  accountId: string;
  name: string;
  description: string | null;
  appliesToContacts: boolean;
  appliesToDeals: boolean;
  /** In order, the deleted ones too. */
  fields: CustomField[];
  updatedAt: Date;
}

export interface CustomFieldTemplateUsage {
  /** By field id; a field nobody answered may be absent. */
  answers: ReadonlyMap<string, number>;
  contactCount: number;
  dealCount: number;
}

const fieldToJSON = ({
  id,
  label,
  type,
  options,
  isRequired,
  defaultValue,
}: CustomField): CustomFieldDTO => ({
  id,
  label,
  type,
  options,
  isRequired,
  defaultValue,
});

/** A model of fields. It knows nothing of who uses it. */
export class CustomFieldTemplate {
  constructor(private readonly props: CustomFieldTemplateProps) {}

  get id(): string {
    return this.props.id;
  }

  get name(): string {
    return this.props.name;
  }

  get description(): string | null {
    return this.props.description;
  }

  get updatedAt(): Date {
    return this.props.updatedAt;
  }

  get allFields(): CustomField[] {
    return this.props.fields;
  }

  /** The ones it has now. */
  get fields(): CustomField[] {
    return this.props.fields.filter((field) => !field.isDeleted);
  }

  public toJSON(): CustomFieldTemplateDTO {
    const { id, name, description, appliesToContacts, appliesToDeals } =
      this.props;
    return {
      id,
      name,
      description,
      appliesToContacts,
      appliesToDeals,
      fields: this.fields.map(fieldToJSON),
      updatedAt: this.updatedAt.toISOString(),
    };
  }

  public toDetail(
    usage: CustomFieldTemplateUsage,
  ): CustomFieldTemplateDetailDTO {
    const { fields, ...rest } = this.toJSON();
    return {
      ...rest,
      fields: fields.map((field) => ({
        ...field,
        answerCount: usage.answers.get(field.id) ?? 0,
      })),
      contactCount: usage.contactCount,
      dealCount: usage.dealCount,
    };
  }
}
