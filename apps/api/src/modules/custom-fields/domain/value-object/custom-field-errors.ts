import type { AppError } from "@shared/error";
import { ConflictError, NotFoundError, ValidationError } from "@shared/error";
import { ErrorCodes } from "@shared/error/error-codes";
import type { RecordKind } from "./record-kind";

export const customTemplateNotFound = (): AppError =>
  new NotFoundError(
    "Custom field template not found",
    undefined,
    ErrorCodes.CUSTOM_FIELD_TEMPLATE_NOT_FOUND,
  );

export const customTemplateNameTaken = (): AppError =>
  new ConflictError(
    "A template already has this name",
    undefined,
    ErrorCodes.CUSTOM_FIELD_TEMPLATE_NAME_TAKEN,
  );

export const customTemplateChanged = (): AppError =>
  new ConflictError(
    "The template changed since it was read",
    undefined,
    ErrorCodes.CUSTOM_FIELD_TEMPLATE_CHANGED,
  );

export const customTemplateLimit = (max: number): AppError =>
  new ConflictError(
    `The account already has ${max} templates`,
    { max },
    ErrorCodes.CUSTOM_FIELD_TEMPLATE_LIMIT,
  );

export const customRecordLimit = (max: number): AppError =>
  new ConflictError(
    `A record has at most ${max} templates`,
    { max },
    ErrorCodes.CUSTOM_FIELD_RECORD_LIMIT,
  );

export const customFieldNotFound = (): AppError =>
  new NotFoundError(
    "Custom field not found",
    undefined,
    ErrorCodes.CUSTOM_FIELD_NOT_FOUND,
  );

export const customTemplateInUse = (): AppError =>
  new ConflictError(
    "A template that was linked to a record is archived, not deleted",
    undefined,
    ErrorCodes.CUSTOM_FIELD_TEMPLATE_IN_USE,
  );

export const customTemplateArchived = (): AppError =>
  new ConflictError(
    "The template is archived",
    undefined,
    ErrorCodes.CUSTOM_FIELD_TEMPLATE_ARCHIVED,
  );

export const customFieldValueInvalid = (fields: string[]): AppError =>
  new ValidationError(
    "A value does not fit its field",
    { fields },
    ErrorCodes.CUSTOM_FIELD_VALUE_INVALID,
  );

export const customFieldRequired = (fields: string[]): AppError =>
  new ValidationError(
    "Required fields are blank",
    { fields },
    ErrorCodes.CUSTOM_FIELD_REQUIRED,
  );

export const recordNotFound = (kind: RecordKind): AppError =>
  kind === "contact"
    ? new NotFoundError(
        "Contact not found",
        undefined,
        ErrorCodes.CONTACT_NOT_FOUND,
      )
    : new NotFoundError("Deal not found", undefined, ErrorCodes.DEAL_NOT_FOUND);
