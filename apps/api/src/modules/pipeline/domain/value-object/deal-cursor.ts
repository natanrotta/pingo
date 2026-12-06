import type { DealSort } from "@pingo/shared-types";
import { BadRequestError } from "@shared/error";
import { ErrorCodes } from "@shared/error/error-codes";

/** Where a page of a column ends: the last deal's sort key and its id. The
 *  manual order goes by position, the two time orders by the time it entered
 *  the stage. */
export type DealPagePosition =
  | { by: "position"; position: string; id: string }
  | { by: "time"; at: Date; id: string };

const POSITION = /^[0-9A-Za-z]{1,64}$/;
const ID = /^[0-9a-f-]{1,64}$/i;
/** Postgres keeps no time past this one. */
const LAST_TIME = Date.UTC(9999, 11, 31);

export const sortsByPosition = (sort: DealSort): boolean => sort === "manual";

/** Opaque to the client, which only sends back what it got. */
export const encodeDealCursor = (position: DealPagePosition): string =>
  position.by === "position"
    ? `p.${position.position}.${position.id}`
    : `t.${position.at.getTime()}.${position.id}`;

const invalid = (): BadRequestError =>
  new BadRequestError("Invalid cursor", undefined, ErrorCodes.BAD_REQUEST);

/** A cursor the client made up, or one of another order, is a bad request. */
export const decodeDealCursor = (
  value: string,
  sort: DealSort,
): DealPagePosition => {
  const [kind, key, id, extra] = value.split(".");
  if (!kind || !key || !id || extra !== undefined || !ID.test(id)) {
    throw invalid();
  }
  if (sortsByPosition(sort)) {
    if (kind !== "p" || !POSITION.test(key)) throw invalid();
    return { by: "position", position: key, id };
  }
  const ms = Number(key);
  if (kind !== "t" || !Number.isInteger(ms) || ms < 0 || ms > LAST_TIME) {
    throw invalid();
  }
  return { by: "time", at: new Date(ms), id };
};
