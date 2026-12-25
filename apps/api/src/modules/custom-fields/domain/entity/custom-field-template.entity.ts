import { isDeepStrictEqual } from "node:util";
import type {
  CustomFieldDTO,
  CustomFieldRollout,
  CustomFieldTemplateDetailDTO,
  CustomFieldTemplateDTO,
} from "@pingo/shared-types";

export interface CustomField extends CustomFieldDTO {
  /** Out of the last version; its answers stay where they were given. */
  isDeleted: boolean;
}

/** What a version keeps of a field: all but its default value, which only
 *  matters to a new link. */
export type VersionField = Omit<CustomFieldDTO, "defaultValue">;

/** What a version of a template keeps. */
export interface TemplateStructure {
  name: string;
  description: string | null;
  fields: VersionField[];
}

export interface CustomFieldTemplateProps {
  id: string;
  accountId: string;
  name: string;
  description: string | null;
  appliesToContacts: boolean;
  appliesToDeals: boolean;
  isArchived: boolean;
  /** The last one, which `fields` is. */
  version: number;
  rollout: CustomFieldRollout | null;
  /** In order, the deleted ones too. */
  fields: CustomField[];
  updatedAt: Date;
}

export interface CustomFieldTemplateUsage {
  /** By field id; a field nobody answered may be absent. */
  answers: ReadonlyMap<string, number>;
  contactCount: number;
  dealCount: number;
  /** Linked with an earlier version. */
  outdatedCount: number;
  /** Taken out of the record, which keeps its answers. */
  unlinkedCount: number;
}

export const UNUSED: CustomFieldTemplateUsage = {
  answers: new Map(),
  contactCount: 0,
  dealCount: 0,
  outdatedCount: 0,
  unlinkedCount: 0,
};

export const versionFieldOf = ({
  id,
  label,
  type,
  options,
  isRequired,
}: VersionField): VersionField => ({ id, label, type, options, isRequired });

const fieldToJSON = (field: CustomField): CustomFieldDTO => ({
  ...versionFieldOf(field),
  defaultValue: field.defaultValue,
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

  get isArchived(): boolean {
    return this.props.isArchived;
  }

  get version(): number {
    return this.props.version;
  }

  get allFields(): CustomField[] {
    return this.props.fields;
  }

  /** The ones it has now. */
  get fields(): CustomField[] {
    return this.props.fields.filter((field) => !field.isDeleted);
  }

  /** Whether a save with this structure changes what a record shows. */
  public hasStructure({
    name,
    description,
    fields,
  }: {
    name: string;
    description: string | null;
    fields: (Omit<VersionField, "id"> & { id?: string })[];
  }): boolean {
    return (
      name === this.name &&
      description === this.description &&
      fields.length === this.fields.length &&
      fields.every((field, index) =>
        isDeepStrictEqual(
          versionFieldOf({ ...field, id: field.id ?? "" }),
          versionFieldOf(this.fields[index]!),
        ),
      )
    );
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
      isArchived: this.isArchived,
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
      outdatedCount: usage.outdatedCount,
      unlinkedCount: usage.unlinkedCount,
      rollout: this.props.rollout,
    };
  }
}
