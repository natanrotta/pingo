import type { CustomFieldValue } from "@pingo/shared-types";
import type { ChangeOrigin } from "@modules/activity/domain/value-object/actor";
import type { VersionField } from "../entity/custom-field-template.entity";
import type { CustomValueWrite } from "../value-object/custom-field-value";
import type { RecordKind } from "../value-object/record-kind";

/** A live contact, or a deal, of the account. */
export interface RecordRef {
  kind: RecordKind;
  accountId: string;
  id: string;
}

export interface RecordField extends VersionField {
  /** Not in the version the record has. */
  isArchived: boolean;
}

/** A template as a record has it: in the version it was linked with, without
 *  the fields taken out of this record. */
export interface RecordTemplate {
  id: string;
  name: string;
  description: string | null;
  /** The template has a later version. */
  isOutdated: boolean;
  /** Those of the version, in order, then the others of the template. */
  fields: RecordField[];
}

export interface RecordCustomFields {
  /** Linked now, in the order they were, without the archived ones. */
  templates: RecordTemplate[];
  /** By field id, of those templates. */
  values: ReadonlyMap<string, CustomFieldValue>;
}

/** Each answers null (or false) when the account has no such record. A write
 *  that changes something logs which field or template it was, never the
 *  answers. */
export interface IRecordCustomFieldsRepository {
  find(record: RecordRef): Promise<RecordCustomFields | null>;
  /** In the template's last version. The first time, with its default values
   *  where there is no answer; again, with the answers it had and every field
   *  back. Nothing happens when it is linked. 404 when the template is not a
   *  live one of the account, 409 when it is archived or past the most a
   *  record has. */
  link(
    record: RecordRef,
    templateId: string,
    origin: ChangeOrigin,
  ): Promise<boolean>;
  /** The answers stay stored. 409 when the template is archived: it comes back
   *  to the records as it left them. */
  unlink(
    record: RecordRef,
    templateId: string,
    origin: ChangeOrigin,
  ): Promise<boolean>;
  /** To the template's last version; the answers stay. 404 when it is not
   *  linked. */
  upgrade(
    record: RecordRef,
    templateId: string,
    origin: ChangeOrigin,
  ): Promise<boolean>;
  /** Takes one field out of this record; its answer stays stored. 404 when the
   *  template is not linked or has no such field. */
  hideField(
    record: RecordRef,
    templateId: string,
    fieldId: string,
    origin: ChangeOrigin,
  ): Promise<boolean>;
  /** 409 when a field is no longer in the version the record has. */
  saveValues(
    record: RecordRef,
    writes: CustomValueWrite[],
    origin: ChangeOrigin,
  ): Promise<boolean>;
}
