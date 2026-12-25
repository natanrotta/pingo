import {
  HISTORY_DEFAULT_LIMIT,
  HISTORY_MAX_LIMIT,
  historyLimit,
} from "./history-limit";

it("reads the lines asked for, between one and the most a history gives", () => {
  expect(historyLimit()).toBe(HISTORY_DEFAULT_LIMIT);
  expect(historyLimit(5)).toBe(5);
  expect(historyLimit(0)).toBe(1);
  expect(historyLimit(10_000)).toBe(HISTORY_MAX_LIMIT);
});
