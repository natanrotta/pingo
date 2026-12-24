import type { CustomFieldValue } from "@pingo/shared-types";
import type { CustomFieldTemplate } from "../entity/custom-field-template.entity";
import type { CustomValueWrite } from "../value-object/custom-field-value";
import type { RecordKind } from "../value-object/record-kind";

/** A live contact, or a deal, of the account. */
export interface RecordRef {
  kind: RecordKind;
  accountId: string;
  id: string;
}

export interface RecordCustomFields {
  /** Linked now, in the order they were. */
  templates: CustomFieldTemplate[];
  /** By field id, of those templates. */
  values: ReadonlyMap<string, CustomFieldValue>;
}

/** Each answers null (or false) when the account has no such record. */
export interface IRecordCustomFieldsRepository {
  find(record: RecordRef): Promise<RecordCustomFields | null>;
  /** The first time, with the template's default values where there is no
   *  answer; again, with the answers it had. Nothing happens when it is
   *  linked. 404 when the template is not a live one of the account, 409 past
   *  the most a record has. */
  link(record: RecordRef, templateId: string): Promise<boolean>;
  /** The answers stay stored. */
  unlink(record: RecordRef, templateId: string): Promise<boolean>;
  /** 409 when a field is not what it was when the answers were checked. */
  saveValues(record: RecordRef, writes: CustomValueWrite[]): Promise<boolean>;
}
