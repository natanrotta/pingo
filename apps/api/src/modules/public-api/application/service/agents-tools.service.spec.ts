import type { ApiAccess } from "@modules/account/domain/entity/api-token.entity";
import type { Agent } from "@modules/ai-actions/domain/entity/agent.entity";
import { DescribeAgentsUseCase } from "@modules/ai-actions/application/use-case/agents";
import { makeAgent } from "@modules/ai-actions/test/agent.factory";
import { DI_TOKENS } from "@core/container/tokens";
import {
  GetAiActionUseCase,
  ListAiActionsUseCase,
} from "@modules/ai-actions/application/use-case/actions";
import {
  ACCOUNT,
  agentCall,
  agentHandoff,
  setupActions,
} from "@modules/ai-actions/test/actions-harness";
import { InMemoryConversationsRepository } from "@modules/conversations/test/in-memory-conversations.repository";
import { chatIdOf } from "@modules/conversations/test/chat.factory";
import { ErrorCodes } from "@shared/error/error-codes";
import { AGENTS_TOOLS } from "./agents-tools.service";
import type { ToolContent } from "./whatsapp-tools.service";

const describeAgents = vi.hoisted(() => ({ execute: vi.fn(), one: vi.fn() }));
const instances = vi.hoisted(() => new Map<unknown, unknown>());
const resolve = vi.hoisted(() =>
  vi.fn((key: unknown) => instances.get(key) ?? describeAgents),
);

vi.mock("tsyringe", async (importOriginal) => ({
  ...((await importOriginal()) as object),
  container: { resolve },
}));

describe("AGENTS_TOOLS", () => {
  const access: ApiAccess = {
    tokenId: "t",
    accountId: "a",
    agentAccess: "all",
    agentIds: [],
  };
  const { signal } = new AbortController();

  const call = (
    name: string,
    args: unknown,
    agent: Agent | null = null,
  ): Promise<ToolContent[]> =>
    AGENTS_TOOLS.find((tool) => tool.name === name)!.run(args, {
      access,
      agent,
      signal,
    });
  const jsonOf = (content: ToolContent[]): unknown =>
    JSON.parse(content[0]!.type === "text" ? content[0]!.text : "null");

  beforeEach(() => vi.clearAllMocks());

  it("are five tools that only read", () => {
    expect(AGENTS_TOOLS.map(({ name, readOnly }) => [name, readOnly])).toEqual([
      ["agents_list", true],
      ["agents_get", true],
      ["actions_get", true],
      ["actions_list", true],
      ["my_work", true],
    ]);
    for (const tool of AGENTS_TOOLS) {
      expect(tool.inputSchema.additionalProperties).toBe(false);
    }
  });

  it("refuse an argument they do not know", async () => {
    for (const tool of AGENTS_TOOLS) {
      await expect(
        tool.run({ notAnArgument: 1 }, { access, agent: makeAgent(), signal }),
      ).rejects.toMatchObject({
        issues: expect.arrayContaining([
          expect.objectContaining({ code: "unrecognized_keys" }),
        ]),
      });
    }
    expect(describeAgents.execute).not.toHaveBeenCalled();
    expect(describeAgents.one).not.toHaveBeenCalled();
  });

  it("agents_list describes the agents of the token's account", async () => {
    describeAgents.execute.mockResolvedValue([{ key: "sdr-bot" }]);

    expect(jsonOf(await call("agents_list", {}))).toEqual([{ key: "sdr-bot" }]);
    expect(jsonOf(await call("agents_list", undefined))).toEqual([
      { key: "sdr-bot" },
    ]);

    expect(resolve).toHaveBeenCalledWith(DescribeAgentsUseCase);
    expect(describeAgents.execute).toHaveBeenNthCalledWith(1, "a");
    expect(describeAgents.execute).toHaveBeenNthCalledWith(2, "a");
  });

  describe("agents_get", () => {
    const agent = makeAgent({ accountId: "a", key: "sdr-bot" });

    it("describes the agent of the key, whoever the connection is", async () => {
      describeAgents.one.mockResolvedValue({ key: "support" });

      expect(
        jsonOf(await call("agents_get", { key: " support " }, agent)),
      ).toEqual({ key: "support" });

      expect(describeAgents.one).toHaveBeenCalledExactlyOnceWith(
        "a",
        "support",
      );
    });

    it.each([[{}], [undefined]])(
      "without a key (%j), describes the agent of the connection",
      async (args) => {
        describeAgents.one.mockResolvedValue({ key: "sdr-bot" });

        expect(jsonOf(await call("agents_get", args, agent))).toEqual({
          key: "sdr-bot",
        });

        expect(describeAgents.one).toHaveBeenCalledExactlyOnceWith(
          "a",
          "sdr-bot",
        );
      },
    );

    it("needs a key on a connection with no agent", async () => {
      await expect(call("agents_get", {})).rejects.toMatchObject({
        name: "ZodError",
      });
      await expect(call("agents_get", { key: " " })).rejects.toMatchObject({
        name: "ZodError",
      });
      expect(describeAgents.one).not.toHaveBeenCalled();
    });
  });

  describe("what an agent reads of its own work", () => {
    const own: ApiAccess = { ...access, accountId: ACCOUNT };
    const me = makeAgent();
    const other = makeAgent({ id: "agent-2", key: "support" });
    const mine = (name: string, args: unknown, agent: Agent | null = me) =>
      AGENTS_TOOLS.find((tool) => tool.name === name)!.run(args, {
        access: own,
        agent,
        signal,
      });
    interface Page {
      items: { status?: string }[];
      hasMore?: boolean;
      nextCursor?: string | null;
    }
    type Work = Page & Record<string, Page> & { id?: string };
    /** These answers come fenced: a title or a reason may quote a contact. */
    const dataOf = (content: ToolContent[]) => {
      const text = content[0]!.type === "text" ? content[0]!.text : "";
      expect(text).toMatch(/<whatsapp-data-[0-9a-f]{16}>/);
      return JSON.parse(
        text.split("\n").find((line) => /^[{[]/.test(line))!,
      ) as Work;
    };
    let harness: ReturnType<typeof setupActions>;
    let conversations: InMemoryConversationsRepository;
    const pipelines = { listSummaries: vi.fn() };
    const deals = { board: vi.fn(), listColumn: vi.fn() };

    beforeEach(() => {
      harness = setupActions();
      conversations = new InMemoryConversationsRepository(ACCOUNT);
      pipelines.listSummaries.mockResolvedValue([]);
      instances
        .set(GetAiActionUseCase, harness.get)
        .set(ListAiActionsUseCase, harness.list)
        .set(DI_TOKENS.ConversationsRepository, conversations)
        .set(DI_TOKENS.PipelinesRepository, pipelines)
        .set(DI_TOKENS.DealsRepository, deals);
    });
    afterEach(() => instances.clear());

    it.each([
      ["actions_get", { actionId: "3f1c2f0e-0000-4000-8000-000000000001" }],
      ["actions_list", {}],
      ["my_work", {}],
    ])("%s needs the agent of the connection", async (name, args) => {
      await expect(mine(name, args, null)).rejects.toMatchObject({
        code: ErrorCodes.AGENT_REQUIRED,
      });
    });

    it("actions_get reads an action of the agent, and never another agent's", async () => {
      const asked = await harness.run.execute(
        agentCall({
          agent: makeAgent({ policy: { send_message: "approval" } }),
        }),
      );

      const action = dataOf(
        await mine("actions_get", { actionId: asked.actionId }),
      );
      expect(action).toMatchObject({
        id: asked.actionId,
        kind: "send_message",
        status: "pending",
        events: [expect.objectContaining({ type: "requested" })],
      });
      // What the user answers the WhatsApp notice with is not the agent's.
      expect(action).not.toHaveProperty("code");

      await expect(
        mine("actions_get", { actionId: asked.actionId }, other),
      ).rejects.toMatchObject({ code: ErrorCodes.AI_ACTION_NOT_FOUND });
      await expect(
        mine("actions_get", { actionId: "not-an-id" }),
      ).rejects.toMatchObject({ name: "ZodError" });
    });

    it("actions_list lists the agent's own actions: settled by default, or what waits", async () => {
      await harness.run.execute(agentCall());
      await harness.run.execute(
        agentCall({
          agent: makeAgent({ policy: { send_message: "approval" } }),
          args: { chat_id: "chat-1", text: "Outra" },
        }),
      );
      await harness.run.execute(
        agentCall({
          agent: other,
          describe: async () => ({ title: "Do outro", chatId: "chat-2" }),
        }),
      );

      const settled = dataOf(await mine("actions_list", {}));
      expect(settled["items"].map((item) => item.status)).toEqual(["executed"]);
      expect(settled["nextCursor"]).toBeNull();

      const open = dataOf(await mine("actions_list", { open: true }));
      expect(open["items"].map((item) => item.status)).toEqual(["pending"]);

      expect(
        dataOf(await mine("actions_list", { statuses: ["failed"] }))["items"],
      ).toEqual([]);
      expect(
        dataOf(await mine("actions_list", {}, other))["items"],
      ).toHaveLength(1);
    });

    it("actions_list goes on from a cursor", async () => {
      for (const text of ["a", "b", "c"]) {
        await harness.run.execute(
          agentCall({ args: { chat_id: "chat-1", text } }),
        );
      }
      const first = dataOf(await mine("actions_list", { limit: 2 }));
      expect(first["items"]).toHaveLength(2);
      const next = dataOf(
        await mine("actions_list", { limit: 2, cursor: first["nextCursor"] }),
      );
      expect(next["items"]).toHaveLength(1);
      expect(next["nextCursor"]).toBeNull();
    });

    it("my_work shows the agent's chats, its open deals and what waits for the user", async () => {
      conversations.addChat({ deviceId: "d1", jid: "ana@lid", name: "Ana" });
      conversations.addChat({ deviceId: "d1", jid: "bia@lid" });
      conversations.addChat({ deviceId: "d1", jid: "caio@lid" });
      await conversations.claimChatForAgent(
        ACCOUNT,
        chatIdOf("ana@lid"),
        me.id,
      );
      await conversations.claimChatForAgent(
        ACCOUNT,
        chatIdOf("bia@lid"),
        other.id,
      );
      pipelines.listSummaries.mockResolvedValue([
        { pipeline: { id: "p-1" }, dealCount: 3 },
        { pipeline: { id: "p-empty" }, dealCount: 0 },
      ]);
      deals.board.mockResolvedValue({
        byStage: new Map([
          ["s-1", 1],
          ["s-2", 0],
        ]),
      });
      const at = new Date("2026-12-01T10:00:00.000Z");
      deals.listColumn.mockResolvedValue({
        cards: [
          {
            id: "deal-1",
            pipelineId: "p-1",
            stageId: "s-1",
            status: "OPEN",
            stageEnteredAt: at,
            lostReason: null,
            closedAt: null,
            valueCents: 1000,
            description: null,
            createdAt: at,
            contact: {
              id: "c-1",
              name: "Ana",
              email: "ana@example.com",
              phone: "5511999990000",
              avatarRef: null,
            },
            contactTags: [],
            dealTags: [],
            assignee: { type: "agent", id: me.id, name: "SDR Bot", color: 0 },
          },
        ],
        next: null,
      });
      await harness.handoff.execute(agentHandoff({ agent: me }));

      const work = dataOf(await mine("my_work", {}));

      expect(work["chats"]).toEqual({
        items: [
          expect.objectContaining({
            chatId: chatIdOf("ana@lid"),
            jid: "ana@lid",
            name: "Ana",
            deviceId: "d1",
          }),
        ],
        hasMore: false,
      });
      expect(work["deals"]).toEqual({
        items: [
          expect.objectContaining({
            id: "deal-1",
            stageId: "s-1",
            contact: { id: "c-1", name: "Ana", phone: "5511999990000" },
          }),
        ],
        hasMore: false,
      });
      expect(work["pending"]).toEqual({
        items: [expect.objectContaining({ status: "handoff_open" })],
        hasMore: false,
      });

      // Only the pipelines and the columns that have a deal of the agent.
      const filter = { assignee: { agentId: me.id }, statuses: ["OPEN"] };
      expect(deals.board).toHaveBeenCalledExactlyOnceWith(
        ACCOUNT,
        "p-1",
        filter,
      );
      expect(deals.listColumn).toHaveBeenCalledExactlyOnceWith(ACCOUNT, {
        pipelineId: "p-1",
        stageId: "s-1",
        filter,
        sort: "longestInStage",
        limit: 50,
      });
    });

    it("my_work is empty for an agent that holds nothing", async () => {
      expect(dataOf(await mine("my_work", undefined))).toEqual({
        chats: { items: [], hasMore: false },
        deals: { items: [], hasMore: false },
        pending: { items: [], hasMore: false },
      });
    });
  });
});
