import { mockLoggerProvider } from "@test/mocks";
import { runOrAskAgain } from "./run-or-ask-again";
import { observeJob } from "./job-observation";
it("reports the final attempt without job payload or error text", async () => {
  const logger = mockLoggerProvider();
  const attempt = {
    id: "id",
    retryCount: 3,
    retryLimit: 3,
    startAfter: new Date(),
    createdOn: new Date(),
    data: "private",
  };
  const error = new Error("private");
  await expect(
    observeJob(
      "queue",
      attempt,
      logger,
      async () => {
        throw error;
      },
      { activeAtStart: 2, capacity: 2 },
    ),
  ).rejects.toBe(error);
  expect(logger.warn).toHaveBeenCalledWith(
    expect.objectContaining({
      attempt: 4,
      activeAtStart: 2,
      capacity: 2,
      outcome: "failed",
    }),
    "job failed",
  );
  expect(JSON.stringify(logger.warn.mock.calls)).not.toContain("private");
});

it("reports a recovered infrastructure failure as rescheduled", async () => {
  const logger = mockLoggerProvider();
  await observeJob(
    "webhook-relay",
    {
      id: "job",
      retryCount: 0,
      retryLimit: 3,
      startAfter: new Date(),
      createdOn: new Date(),
    },
    logger,
    () =>
      runOrAskAgain(
        async () => {
          throw new Error("connection");
        },
        async () => {},
        vi.fn(),
      ),
  );
  expect(logger.info).toHaveBeenCalledWith(
    expect.objectContaining({ outcome: "rescheduled" }),
    "job finished",
  );
});
