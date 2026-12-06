import {
  PromoteScheduledEmailCampaignsUseCase,
  RunEmailSendsUseCase,
} from "@modules/email-marketing/application/use-case/sends";
import { runEmailSchedulePromote, runEmailSends } from "./email-sends.job";

const registry = vi.hoisted(() => new Map<unknown, unknown>());
vi.mock("tsyringe", async (importOriginal) => ({
  ...((await importOriginal()) as object),
  container: { resolve: (token: unknown) => registry.get(token) },
}));

describe("e-mail jobs", () => {
  it("runs one send round", async () => {
    const run = { execute: vi.fn().mockResolvedValue({}) };
    registry.set(RunEmailSendsUseCase, run);
    await runEmailSends();
    expect(run.execute).toHaveBeenCalledOnce();
  });

  it("promotes the scheduled campaigns that are due", async () => {
    const promote = { execute: vi.fn().mockResolvedValue(0) };
    registry.set(PromoteScheduledEmailCampaignsUseCase, promote);
    await runEmailSchedulePromote();
    expect(promote.execute).toHaveBeenCalledOnce();
  });
});
