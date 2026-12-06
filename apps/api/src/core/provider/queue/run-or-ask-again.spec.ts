import { FAILED_JOB_RETRY_MS, runOrAskAgain } from "./run-or-ask-again";

describe("runOrAskAgain", () => {
  const now = new Date("2026-12-06T12:00:00Z");
  const askAgain = vi.fn<(runAt: Date) => Promise<void>>();
  const onFailure = vi.fn();

  beforeEach(() => {
    vi.clearAllMocks();
    vi.useFakeTimers({ now, toFake: ["Date"] });
    askAgain.mockResolvedValue(undefined);
  });
  afterEach(() => vi.useRealTimers());

  it("runs the job and asks for nothing when it works", async () => {
    const run = vi.fn().mockResolvedValue(undefined);
    await runOrAskAgain(run, askAgain, onFailure);
    expect(run).toHaveBeenCalledOnce();
    expect(askAgain).not.toHaveBeenCalled();
    expect(onFailure).not.toHaveBeenCalled();
  });

  it("a failure is reported and the job asked for again later, not raised", async () => {
    const error = new TypeError("db down");
    await expect(
      runOrAskAgain(() => Promise.reject(error), askAgain, onFailure),
    ).resolves.toBeUndefined();
    expect(onFailure).toHaveBeenCalledWith(error);
    expect(askAgain).toHaveBeenCalledExactlyOnceWith(
      new Date(now.getTime() + FAILED_JOB_RETRY_MS),
    );
  });

  it("raises when the job cannot be asked for again either (pg-boss retries it)", async () => {
    askAgain.mockRejectedValue(new Error("queue down"));
    await expect(
      runOrAskAgain(
        () => Promise.reject(new TypeError("db down")),
        askAgain,
        onFailure,
      ),
    ).rejects.toThrow("queue down");
  });
});
