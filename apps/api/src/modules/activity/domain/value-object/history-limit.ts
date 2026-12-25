export const HISTORY_DEFAULT_LIMIT = 100;
export const HISTORY_MAX_LIMIT = 200;

/** How many lines of a history to read, of the ones asked for. */
export const historyLimit = (asked: number = HISTORY_DEFAULT_LIMIT): number =>
  Math.min(Math.max(asked, 1), HISTORY_MAX_LIMIT);
