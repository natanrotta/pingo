import type {
  CustomFieldTemplate,
  CustomFieldTemplateUsage,
} from "../entity/custom-field-template.entity";
import type { FieldsPlan } from "../value-object/custom-field-plan";

export interface CustomFieldTemplateData {
  name: string;
  description: string | null;
  appliesToContacts: boolean;
  appliesToDeals: boolean;
}

/** A name is one live template's per account, whatever its case (409
 *  `CUSTOM_FIELD_TEMPLATE_NAME_TAKEN`). Writes hold the account, so its limits
 *  (templates, and how many apply by themselves to each kind of record) hold
 *  too. */
export interface ICustomFieldTemplatesRepository {
  /** The live ones, by name. */
  list(accountId: string): Promise<CustomFieldTemplate[]>;
  /** The live ones of the ids given. */
  findByIds(accountId: string, ids: string[]): Promise<CustomFieldTemplate[]>;
  usage(accountId: string, id: string): Promise<CustomFieldTemplateUsage>;
  create(
    accountId: string,
    data: CustomFieldTemplateData,
    plan: FieldsPlan,
  ): Promise<CustomFieldTemplate>;
  /** Null when the account has no such live template; 409 when it is not the
   *  version of `readAt`, or a retyped field has answers. A field the plan
   *  leaves out is deleted. */
  update(
    accountId: string,
    id: string,
    readAt: Date,
    data: CustomFieldTemplateData,
    plan: FieldsPlan,
  ): Promise<CustomFieldTemplate | null>;
  /** Off every record: links and answers stay stored, out of sight. */
  delete(accountId: string, id: string): Promise<boolean>;
}
