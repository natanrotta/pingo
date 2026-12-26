import { givenWork } from "@modules/ai-actions/test/mock-agent-works.repository";
import {
  type CrmWorld,
  crmWorld,
  dataOf,
} from "@modules/public-api/test/crm-actions-harness";
import { ErrorCodes } from "@shared/error/error-codes";
import { AGENT_ACTIONS } from "./index";

const instances = vi.hoisted(() => new Map<unknown, unknown>());
vi.mock("tsyringe", async (original) => ({
  ...((await original()) as object),
  container: { resolve: (key: unknown) => instances.get(key) },
}));

const workId = "0b0f1c1e-6f0a-4c55-9d3e-3f1a1e6f7a11";

describe("a call about a work", () => {
  let world: CrmWorld;
  const create = (args: object = {}) =>
    world.call(AGENT_ACTIONS, "contacts_create", {
      name: "Ana",
      email: "ana@x.com",
      workId,
      ...args,
    });
  /** What comes after the first answer. */
  const noteOf = (content: Awaited<ReturnType<typeof create>>) =>
    content[1]?.type === "text" ? JSON.parse(content[1].text) : null;

  beforeEach(async () => {
    world = await crmWorld(instances);
    world.policy({ create_contact: "direct" });
    world.ai.works.findById.mockResolvedValue(givenWork(workId));
  });

  it("is made once: the second one gets the first one's result", async () => {
    const first = await create();
    const again = await create({ reason: "Trying again" });

    expect(dataOf(again)).toEqual(dataOf(first));
    expect(noteOf(first)).toBeNull();
    expect(noteOf(again)).toMatchObject({
      repeated: true,
      actionId: world.lastAction()?.id,
      message: expect.stringContaining("nada foi feito de novo"),
    });
    expect(world.contacts.rows.size).toBe(1);
    expect(world.ai.actions.rows).toHaveLength(1);
    expect(world.lastAction()).toMatchObject({ workId });
  });

  it("is refused before anything when the work is not the agent's", async () => {
    world.ai.works.findById.mockResolvedValue(null);
    await expect(create()).rejects.toMatchObject({
      code: ErrorCodes.AGENT_WORK_NOT_FOUND,
    });
    await expect(create({ workId: "work-1" })).rejects.toMatchObject({
      name: "ZodError",
    });
    expect(world.contacts.rows.size).toBe(0);
    expect(world.ai.actions.rows).toHaveLength(0);
  });

  it("without a work, runs every time it is made", async () => {
    await create({ workId: undefined });
    await create({ workId: undefined, email: "bia@x.com" });
    expect(world.contacts.rows.size).toBe(2);
    expect(world.ai.works.findById).not.toHaveBeenCalled();
  });

  it("while it waits for the user, says so again", async () => {
    world.policy({ create_contact: "approval" });
    const first = dataOf(await create());
    expect(first).toMatchObject({ status: "pending_approval" });
    expect(dataOf(await create())).toEqual(first);
    expect(world.ai.actions.rows).toHaveLength(1);
  });

  it.each([
    ["executing", "executing", "ainda está rodando"],
    ["unconfirmed", "unconfirmed", "parou no meio"],
  ] as const)(
    "when the first one is %s, says it",
    async (status, said, text) => {
      await create();
      world.lastAction()!.status = status;
      expect(dataOf(await create())).toEqual({
        status: said,
        actionId: world.lastAction()?.id,
        message: expect.stringContaining(text),
      });
      expect(world.contacts.rows.size).toBe(1);
    },
  );

  it("passes a deal on to the user as part of the work", async () => {
    const ana = await world.seedContact("Ana");
    const deal = await world.deals.create("a", {
      contactId: ana.id,
      pipelineId: world.pipelineId,
      stageId: world.base.id,
      tagIds: [],
      assignee: { type: "agent", agentId: world.agent.id },
    });
    const assign = () =>
      world.call(AGENT_ACTIONS, "deals_assign", {
        dealId: deal!.id,
        to: "user",
        workId,
      });
    await assign();
    expect(world.lastAction()).toMatchObject({
      workId,
      status: "handoff_open",
    });
    world.lastAction()!.status = "handoff_assumed";
    expect(dataOf(await assign())).toMatchObject({
      status: "handoff_assumed",
      actionId: world.lastAction()?.id,
    });
    expect(world.ai.actions.rows).toHaveLength(1);
  });

  it("answers with the first call when that one is why this makes no sense", async () => {
    await create();
    const done = world.lastAction()!;
    // It read the queue before the first one wrote.
    vi.spyOn(world.ai.actions, "findByWorkCall").mockResolvedValueOnce(null);
    const plan = vi
      .spyOn(
        AGENT_ACTIONS.find(({ name }) => name === "contacts_create")!,
        "plan",
      )
      .mockRejectedValueOnce(new Error("Gone"));

    expect(noteOf(await create())).toMatchObject({
      repeated: true,
      actionId: done.id,
    });
    plan.mockRestore();
  });
});
