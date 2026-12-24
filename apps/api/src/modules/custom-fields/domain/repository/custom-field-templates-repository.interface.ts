import type {
  CustomFieldTemplate,
  CustomFieldTemplateUsage,
} from "../entity/custom-field-template.entity";
import type { FieldsPlan } from "../value-object/custom-field-plan";

export interface RolloutTurn {
  moved: number;
  /** Records are still waiting for it. */
  isPending: boolean;
}

export interface CustomFieldTemplateData {
  name: string;
  description: string | null;
  appliesToContacts: boolean;
  appliesToDeals: boolean;
}

export interface TemplateSave {
  data: CustomFieldTemplateData;
  plan: FieldsPlan;
  /** Makes a version of it, which every new link has from now on. */
  isNewVersion: boolean;
  /** Its last version goes to the records that have an earlier one too. */
  isRollout: boolean;
}

/** A name is one live template's per account, whatever its case (409
 *  `CUSTOM_FIELD_TEMPLATE_NAME_TAKEN`). Writes hold the account, so its limits
 *  (templates, and how many apply by themselves to each kind of record) hold
 *  too. */
export interface ICustomFieldTemplatesRepository {
  /** The live ones, by name, the archived ones too. */
  list(accountId: string): Promise<CustomFieldTemplate[]>;
  /** The live ones of the ids given. */
  findByIds(accountId: string, ids: string[]): Promise<CustomFieldTemplate[]>;
  usage(accountId: string, id: string): Promise<CustomFieldTemplateUsage>;
  create(
    accountId: string,
    data: CustomFieldTemplateData,
    plan: FieldsPlan,
  ): Promise<CustomFieldTemplate>;
  /** Null when the account has no such live template; 409 when it changed
   *  since `readAt` or is archived. A field the plan leaves out is out of the
   *  last version; no record is written. */
  update(
    accountId: string,
    id: string,
    readAt: Date,
    save: TemplateSave,
  ): Promise<CustomFieldTemplate | null>;
  /** False when there is no such one; 409 when it was ever linked. */
  delete(accountId: string, id: string): Promise<boolean>;
  /** Out of use, or back in it. An archived one no longer applies by itself.
   *  False when there is no such one. */
  setArchived(
    accountId: string,
    id: string,
    isArchived: boolean,
  ): Promise<boolean>;
  /** Its last version is to go to every record that has an earlier one. False
   *  when there is no such one. */
  startRollout(accountId: string, id: string): Promise<boolean>;
  /** Takes the version being rolled out to at most `limit` records of each
   *  kind, and ends the rollout when none is left. The answers are not
   *  touched. */
  rolloutTurn(
    accountId: string,
    id: string,
    limit: number,
  ): Promise<RolloutTurn>;
  failRollout(accountId: string, id: string): Promise<void>;
  /** Of every account, for the job that starts them again at boot. */
  rolloutsInternal(): Promise<{ accountId: string; id: string }[]>;
}
