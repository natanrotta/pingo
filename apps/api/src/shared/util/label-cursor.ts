import { BadRequestError } from "@shared/error";
import { ErrorCodes } from "@shared/error/error-codes";

/** A place in a list ordered by a label and then an id: the id breaks a tie
 *  between rows with the same label, so none is skipped or repeated. */
export interface LabelPosition {
  label: string;
  id: string;
}

/** Opaque to the client, which only sends back what it got: the label may
 *  hold any character, so both go as base64url JSON. */
export const encodeLabelCursor = ({ label, id }: LabelPosition): string =>
  Buffer.from(JSON.stringify([label, id]), "utf8").toString("base64url");

/** The ids are UUIDs; a long one, or one with spaces, was made up. (Both are
 *  only ever bound parameters.) */
const ID = /^[^\s]{1,64}$/u;
const MAX_LABEL = 200;
const BASE64URL = /^[A-Za-z0-9_-]{1,1000}$/;

const invalid = (): BadRequestError =>
  new BadRequestError("Invalid cursor", undefined, ErrorCodes.BAD_REQUEST);

/** A cursor the client made up is a bad request, never a 500. */
export const decodeLabelCursor = (value: string): LabelPosition => {
  if (!BASE64URL.test(value)) throw invalid();
  let parsed: unknown;
  try {
    parsed = JSON.parse(Buffer.from(value, "base64url").toString("utf8"));
  } catch {
    throw invalid();
  }
  if (!Array.isArray(parsed) || parsed.length !== 2) throw invalid();
  const [label, id] = parsed as unknown[];
  if (
    typeof label !== "string" ||
    typeof id !== "string" ||
    label.length === 0 ||
    label.length > MAX_LABEL ||
    !ID.test(id)
  ) {
    throw invalid();
  }
  return { label, id };
};
