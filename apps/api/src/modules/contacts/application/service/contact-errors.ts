import { ConflictError, NotFoundError, ValidationError } from "@shared/error";
import { ErrorCodes } from "@shared/error/error-codes";

export const contactNotFound = (): NotFoundError =>
  new NotFoundError(
    "Contact not found",
    undefined,
    ErrorCodes.CONTACT_NOT_FOUND,
  );

export const tagNotFound = (): NotFoundError =>
  new NotFoundError("Tag not found", undefined, ErrorCodes.TAG_NOT_FOUND);

export const contactEmailTaken = (): ConflictError =>
  new ConflictError(
    "A contact already has this e-mail",
    undefined,
    ErrorCodes.CONTACT_EMAIL_TAKEN,
  );

export const contactPhoneTaken = (): ConflictError =>
  new ConflictError(
    "A contact already has this phone",
    undefined,
    ErrorCodes.CONTACT_PHONE_TAKEN,
  );

export const tagLabelTaken = (): ConflictError =>
  new ConflictError(
    "A tag already has this label",
    undefined,
    ErrorCodes.TAG_LABEL_TAKEN,
  );

export const contactInvalidPhone = (): ValidationError =>
  new ValidationError(
    "Invalid phone",
    undefined,
    ErrorCodes.CONTACT_INVALID_PHONE,
  );

export const contactNeedsEmailOrPhone = (): ValidationError =>
  new ValidationError(
    "A contact needs an e-mail or a phone",
    undefined,
    ErrorCodes.CONTACT_NEEDS_EMAIL_OR_PHONE,
  );

export const contactImportNotFound = (): NotFoundError =>
  new NotFoundError(
    "Import not found",
    undefined,
    ErrorCodes.CONTACT_IMPORT_NOT_FOUND,
  );

export const contactImportRunning = (): ConflictError =>
  new ConflictError(
    "Another import of contacts is running",
    undefined,
    ErrorCodes.CONTACT_IMPORT_RUNNING,
  );

export const contactImportNotPending = (): ConflictError =>
  new ConflictError(
    "The import is not waiting to start",
    undefined,
    ErrorCodes.CONTACT_IMPORT_NOT_PENDING,
  );

export const contactImportEmpty = (): ValidationError =>
  new ValidationError(
    "The file has no lines to import",
    undefined,
    ErrorCodes.CONTACT_IMPORT_EMPTY,
  );

export const contactImportTooManyRows = (
  rows: number,
  limit: number,
): ValidationError =>
  new ValidationError(
    `The file has more than ${limit} lines`,
    { rows, limit },
    ErrorCodes.CONTACT_IMPORT_TOO_MANY_ROWS,
  );

export const contactImportInvalidMapping = (reason: string): ValidationError =>
  new ValidationError(
    reason,
    undefined,
    ErrorCodes.CONTACT_IMPORT_INVALID_MAPPING,
  );
