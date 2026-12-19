import { mockLoggerProvider } from "@test/mocks";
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
