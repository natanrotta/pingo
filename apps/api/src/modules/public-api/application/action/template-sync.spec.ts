import { templateSyncAction } from "./channels.action";
describe("MCP template sync", () => {
  it("passes the caller's account to the injected service", async () => {
    const sync = vi.fn().mockResolvedValue(null);
    const action = templateSyncAction({ find: vi.fn(), sync });
    const context = {
      accountId: "a",
      agentId: "agent",
      t: (key: string) => key,
      origin: { source: "mcp" as const, actor: null },
    };
    await action.execute({}, context);
    expect(sync).toHaveBeenCalledWith("a", null);
  });
});
