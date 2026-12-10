import type { Request, Response } from "express";
import { ErrorCodes } from "@shared/error/error-codes";
import { requireAccountToken } from "./require-account-token.middleware";

const run = (agentAccess: "all" | "selected") => {
  const req = {
    apiAuth: { tokenId: "t", accountId: "acc-1", agentAccess, agentIds: [] },
  } as unknown as Request;
  const next = vi.fn();
  requireAccountToken()(req, {} as Response, next);
  return next;
};

describe("requireAccountToken", () => {
  it("lets a token of the whole account write", () => {
    expect(run("all")).toHaveBeenCalledWith();
  });

  it("refuses a write of a token limited to some agents: no policy stands here", () => {
    expect(run("selected")).toHaveBeenCalledWith(
      expect.objectContaining({
        code: ErrorCodes.AGENT_REQUIRED,
        statusCode: 403,
      }),
    );
  });
});
