import {
  AI_ACTION_KINDS,
  type DealCardDTO,
  type DealNoteDTO,
} from "@pingo/shared-types";
import {
  type CrmWorld,
  crmWorld,
  dataOf,
} from "@modules/public-api/test/crm-actions-harness";
import { ErrorCodes } from "@shared/error/error-codes";
import { DEALS_ACTIONS } from "./deals.action";

const instances = vi.hoisted(() => new Map<unknown, unknown>());

vi.mock("tsyringe", async (importOriginal) => ({
  ...((await importOriginal()) as object),
  container: { resolve: (key: unknown) => instances.get(key) },
}));

const NOBODY = "7c1a1f0e-9d0b-4a53-8f39-3f0f1c1d2e3f";

interface Pending {
  status: string;
  actionId: string;
}

describe("DEALS_ACTIONS", () => {
  let world: CrmWorld;
  let ana: { id: string };
  let stage: { id: string };
  let proposal: { id: string };

  const call = (name: string, args: unknown) =>
    world.call(DEALS_ACTIONS, name, args);
  const create = async (extra: Record<string, unknown> = {}) =>
    dataOf<DealCardDTO>(
      await call("deals_create", {
        pipelineId: world.pipelineId,
        stageId: world.base.id,
        contactId: ana.id,
        ...extra,
      }),
    );
  const types = () => world.recorder.events.map(({ type }) => type);

  beforeEach(async () => {
    world = await crmWorld(instances);
    ana = await world.seedContact("Ana");
    const saved = await world.stages.save("a", world.pipelineId, [
      { name: "Qualificação", color: "blue" },
      { name: "Proposta", color: "green" },
    ]);
    const [first, second] = saved!.filter(({ kind }) => kind === "CUSTOM");
    stage = first!;
    proposal = second!;
  });

  it("are the tools the catalog names for the deals", () => {
    const expected = AI_ACTION_KINDS.filter(
      ({ group }) => group === "deals",
    ).flatMap(({ tools }) => [...tools]);
    expect(DEALS_ACTIONS.map(({ name }) => name).sort()).toEqual(
      [...new Set(expected)].sort(),
    );
  });

  it("never shows a key in place of a text", async () => {
    const deal = await create();
    const reason = world.reasons.seed({ label: "Preço" });
    world.seedAgent("closer");
    world.policy(
      Object.fromEntries(
        AI_ACTION_KINDS.map(({ key }) => [key, "approval" as const]),
      ),
    );
    const before = world.ai.actions.rows.length;
    const calls: [string, unknown][] = [
      [
        "deals_create",
        {
          pipelineId: world.pipelineId,
          stageId: stage.id,
          contactId: ana.id,
          valueCents: 1000,
        },
      ],
      [
        "deals_import",
        {
          pipelineId: world.pipelineId,
          stageId: stage.id,
          filter: { search: "ana" },
        },
      ],
      ["deals_move", { dealId: deal.id, stageId: stage.id }],
      ["deals_set_status", { dealId: deal.id, status: "WON" }],
      [
        "deals_set_status",
        { dealId: deal.id, status: "LOST", lostReasonId: reason.id },
      ],
      ["deals_delete", { dealId: deal.id }],
      ["deals_assign", { dealId: deal.id, to: "agent", agentKey: "closer" }],
      ["deals_assign", { dealId: deal.id, to: "nobody" }],
      ["deals_update", { dealId: deal.id, valueCents: 5000, tagIds: [] }],
      ["deals_notes_add", { dealId: deal.id, text: "Quer proposta" }],
      [
        "pipelines_save_stages",
        {
          pipelineId: world.pipelineId,
          stages: [{ id: stage.id, name: "Triagem", color: "blue" }],
        },
      ],
      ["pipelines_create", { name: "Outbound" }],
      [
        "pipeline_groups_create",
        { name: "Vendas", color: "blue", emoji: "🚀" },
      ],
    ];
    for (const [name, args] of calls) {
      expect(dataOf<Pending>(await call(name, args)).status).toBe(
        "pending_approval",
      );
    }
    const rows = world.ai.actions.rows.slice(before);
    expect(rows).toHaveLength(calls.length);
    expect(
      JSON.stringify(
        rows.map(({ title, summary, body }) => [title, summary, body]),
      ),
    ).not.toMatch(/contacts\.|deals\./);
    expect(rows.map(({ kind }) => kind)).toEqual([
      "create_deal",
      "import_deals",
      "move_deal",
      "win_deal",
      "lose_deal",
      "remove_deal",
      "deal_owner",
      "deal_owner",
      "edit_deal",
      "deal_note",
      "edit_stages",
      "create_pipe",
      "create_pipe",
    ]);
  });

  it("creates a deal directly, and the agent becomes its assignee", async () => {
    const vip = world.tags.seed({ label: "VIP" });
    world.deals.tags.set(vip.id, { id: vip.id, label: "VIP", color: "blue" });
    const deal = await create({
      stageId: stage.id,
      valueCents: 150000,
      tagIds: [vip.id],
    });
    expect(deal).toMatchObject({
      stageId: stage.id,
      status: "OPEN",
      valueCents: 150000,
      assignee: { type: "agent", id: world.agent.id },
    });
    const row = world.lastAction();
    expect(row).toMatchObject({
      kind: "create_deal",
      status: "executed",
      title: "Criar negócio",
      summary: "Inbound › Qualificação",
      targetType: "deal",
      targetLabel: "Ana",
      contactId: ana.id,
      pipelineId: world.pipelineId,
      dealId: null,
      body: {
        blocks: [
          {
            type: "fields",
            items: [
              { label: "Contato", value: "Ana" },
              { label: "Origem", value: "Inbound" },
              { label: "Etapa", value: "Qualificação" },
              { label: "Valor", value: "1500.00" },
              { label: "Tags", value: "VIP" },
            ],
          },
        ],
      },
    });
    // The history line of the deal opens the action.
    expect(world.recorder.events[0]).toMatchObject({
      type: "deal.created",
      origin: {
        actor: { type: "agent", agentId: world.agent.id },
        source: "mcp",
        aiActionId: row?.id,
      },
    });
    expect(types()).toEqual(["deal.created", "deal.assigned"]);
  });

  it("refuses a deal for nobody, in no stage, or born in the last stage", async () => {
    await expect(create({ contactId: NOBODY })).rejects.toMatchObject({
      code: ErrorCodes.CONTACT_NOT_FOUND,
    });
    await expect(create({ stageId: NOBODY })).rejects.toMatchObject({
      code: ErrorCodes.PIPELINE_STAGE_NOT_FOUND,
    });
    await expect(create({ stageId: world.done.id })).rejects.toMatchObject({
      code: ErrorCodes.DEAL_STATUS_STAGE_MISMATCH,
    });
    await expect(create({ status: "LOST" })).rejects.toMatchObject({
      name: "ZodError",
    });
    expect(world.ai.actions.rows).toHaveLength(0);
  });

  it("holds an import for the user, by ids or by a filter of the base", async () => {
    const bia = await world.seedContact("Bia");
    const pending = dataOf<Pending>(
      await call("deals_import", {
        pipelineId: world.pipelineId,
        stageId: stage.id,
        contactIds: [ana.id, bia.id, NOBODY],
      }),
    );
    expect(pending.status).toBe("pending_approval");
    expect(world.deals.rows.size).toBe(0);
    expect(world.lastAction()).toMatchObject({
      kind: "import_deals",
      status: "pending",
      title: "Trazer contatos da base",
      summary: "2 contatos para Inbound › Qualificação",
      targetType: "pipeline",
      targetLabel: "Inbound",
      pipelineId: world.pipelineId,
      body: { blocks: [{ type: "fields" }, { items: ["Ana", "Bia"] }] },
    });
    expect(await world.approve(DEALS_ACTIONS, pending.actionId)).toMatchObject({
      status: "queued",
      total: 2,
    });

    const filtered = dataOf<Pending>(
      await call("deals_import", {
        pipelineId: world.pipelineId,
        stageId: stage.id,
        filter: { search: "bia" },
      }),
    );
    expect(world.lastAction()).toMatchObject({
      summary: "1 contato para Inbound › Qualificação",
    });
    // Who matches the filter later is not who the user was shown.
    await world.seedContact("Bianca");
    expect(await world.approve(DEALS_ACTIONS, filtered.actionId)).toMatchObject(
      {
        status: "queued",
        total: 1,
      },
    );

    await expect(
      call("deals_import", {
        pipelineId: world.pipelineId,
        stageId: stage.id,
        filter: { search: "ninguém" },
      }),
    ).rejects.toMatchObject({ code: ErrorCodes.CONTACT_NOT_FOUND });
    await expect(
      call("deals_import", {
        pipelineId: world.pipelineId,
        stageId: stage.id,
        contactIds: [ana.id],
        filter: {},
      }),
    ).rejects.toMatchObject({ name: "ZodError" });
  });

  it("asks first when an import a policy allows brings more than 50 contacts", async () => {
    world.policy({ import_deals: "direct" });
    const many = [ana.id];
    for (let index = 0; index < 50; index += 1) {
      many.push((await world.seedContact(`Contato ${index}`)).id);
    }
    const import_ = (contactIds: string[]) =>
      call("deals_import", {
        pipelineId: world.pipelineId,
        stageId: stage.id,
        contactIds,
      });
    expect(dataOf(await import_(many.slice(0, 50)))).toMatchObject({
      status: "queued",
      total: 50,
    });
    expect(dataOf<Pending>(await import_(many)).status).toBe(
      "pending_approval",
    );
    expect(world.deals.rows.size).toBe(0);
    expect(world.pending).toHaveLength(1);
  });

  it("moves a deal of the agent", async () => {
    const deal = await create();
    const moved = dataOf<DealCardDTO>(
      await call("deals_move", {
        dealId: deal.id,
        stageId: stage.id,
        fromStageId: world.base.id,
      }),
    );
    expect(moved.stageId).toBe(stage.id);
    expect(world.lastAction()).toMatchObject({
      kind: "move_deal",
      status: "executed",
      title: "Mover de etapa",
      summary: "Base → Qualificação",
      dealId: deal.id,
      contactId: ana.id,
      pipelineId: world.pipelineId,
      targetType: "deal",
      targetLabel: "Ana",
    });
    expect(types()).toContain("deal.stage_moved");
  });

  it("refuses a move that is not what the agent saw", async () => {
    const deal = await create();
    const move = (args: Record<string, unknown>) =>
      call("deals_move", { dealId: deal.id, ...args });
    await expect(move({ stageId: world.base.id })).rejects.toMatchObject({
      message: "The deal is already in this stage",
    });
    await expect(
      move({ stageId: proposal.id, fromStageId: stage.id }),
    ).rejects.toMatchObject({ message: "The deal is no longer in that stage" });
    await expect(move({ stageId: world.done.id })).rejects.toMatchObject({
      code: ErrorCodes.DEAL_STATUS_STAGE_MISMATCH,
    });
    await expect(move({ stageId: NOBODY })).rejects.toMatchObject({
      code: ErrorCodes.PIPELINE_STAGE_NOT_FOUND,
    });
    await expect(
      call("deals_move", { dealId: NOBODY, stageId: stage.id }),
    ).rejects.toMatchObject({ code: ErrorCodes.DEAL_NOT_FOUND });
    // Only the create is in the history: a call not understood records nothing.
    expect(world.ai.actions.rows).toHaveLength(1);
  });

  it("refuses and records a write to a deal that is with someone else", async () => {
    const deal = await create();
    world.deals.users.set("u-1", { accountId: "a", name: "Natan" });
    await world.deals.assign("a", deal.id, { type: "user", userId: "u-1" });
    await expect(
      call("deals_move", { dealId: deal.id, stageId: stage.id }),
    ).rejects.toMatchObject({ code: ErrorCodes.AGENT_NOT_ASSIGNEE });
    expect(world.lastAction()).toMatchObject({
      kind: "move_deal",
      status: "blocked",
      dealId: deal.id,
    });
    expect(world.deals.rows.get(deal.id)?.stageId).toBe(world.base.id);
  });

  it("writes in no deal that is with nobody until it takes it", async () => {
    const deal = await create();
    await world.deals.assign("a", deal.id, null);
    const move = () =>
      call("deals_move", { dealId: deal.id, stageId: stage.id });
    await expect(move()).rejects.toMatchObject({
      code: ErrorCodes.AGENT_NOT_ASSIGNEE,
      message: expect.stringContaining("deals_claim"),
    });
    expect(world.deals.rows.get(deal.id)?.assignee).toBeNull();

    expect(
      dataOf<DealCardDTO>(await call("deals_claim", { dealId: deal.id })),
    ).toMatchObject({ assignee: { type: "agent", id: world.agent.id } });
    const row = world.lastAction();
    expect(row).toMatchObject({
      kind: "claim_deal",
      status: "executed",
      title: "Assumir negócio",
      summary: "Inbound › Base",
      dealId: deal.id,
    });
    expect(world.recorder.events.at(-1)).toMatchObject({
      type: "deal.assigned",
      payload: { from: null, taken: true },
      origin: { aiActionId: row?.id },
    });
    await move();
    expect(world.deals.rows.get(deal.id)?.stageId).toBe(stage.id);
  });

  it("takes no deal that is its own or somebody else's, even with an approval", async () => {
    const deal = await create();
    const claim = () => call("deals_claim", { dealId: deal.id });
    await expect(claim()).rejects.toMatchObject({
      message: "This deal is already yours",
    });
    world.policy({ claim_deal: "approval" });
    await world.deals.assign("a", deal.id, null);
    const { actionId } = dataOf<Pending>(await claim());
    const closer = world.seedAgent("closer");
    const withCloser = { type: "agent" as const, agentId: closer.id };
    await world.deals.assign("a", deal.id, withCloser);
    await expect(claim()).rejects.toMatchObject({
      code: ErrorCodes.AGENT_NOT_ASSIGNEE,
    });
    await expect(world.approve(DEALS_ACTIONS, actionId)).rejects.toMatchObject({
      code: ErrorCodes.AGENT_NOT_ASSIGNEE,
    });
    expect(world.deals.rows.get(deal.id)?.assignee).toMatchObject({
      id: closer.id,
    });
  });

  it("refuses and records what the policy blocks", async () => {
    const deal = await create();
    world.policy({ move_deal: "blocked" });
    await expect(
      call("deals_move", { dealId: deal.id, stageId: stage.id }),
    ).rejects.toMatchObject({ code: ErrorCodes.AGENT_ACTION_BLOCKED });
    expect(world.lastAction()).toMatchObject({
      kind: "move_deal",
      status: "blocked",
    });
    expect(world.deals.rows.get(deal.id)?.stageId).toBe(world.base.id);
  });

  it("fails an approved move when the deal moved or closed meanwhile", async () => {
    world.policy({ move_deal: "approval" });
    const deal = await create();
    const ask = async (args: Record<string, unknown>) =>
      dataOf<Pending>(await call("deals_move", { dealId: deal.id, ...args }))
        .actionId;
    const toStage = await ask({ stageId: stage.id });
    const fromBase = await ask({
      stageId: proposal.id,
      fromStageId: world.base.id,
    });
    expect(world.deals.rows.get(deal.id)?.stageId).toBe(world.base.id);
    expect(world.ai.actions.logged.map(({ type }) => type)).toEqual([
      "action.requested",
      "action.requested",
    ]);

    // The user drags it to the stage the first request asked for.
    await world.deals.move("a", deal.id, { stageId: stage.id }, new Date());
    await expect(world.approve(DEALS_ACTIONS, toStage)).rejects.toMatchObject({
      message: "The deal is already in this stage",
    });
    await expect(world.approve(DEALS_ACTIONS, fromBase)).rejects.toMatchObject({
      message: "The deal is no longer in that stage",
    });

    // Back where the agent saw it, the same approval runs.
    await world.deals.move(
      "a",
      deal.id,
      { stageId: world.base.id },
      new Date(),
    );
    expect(await world.approve(DEALS_ACTIONS, fromBase)).toMatchObject({
      stageId: proposal.id,
    });

    // Won meanwhile: it does not leave Concluído by an old request.
    const again = await ask({ stageId: stage.id });
    await world.deals.changeStatus(
      "a",
      deal.id,
      { status: "WON", lostReason: null },
      new Date(),
    );
    await expect(world.approve(DEALS_ACTIONS, again)).rejects.toMatchObject({
      message: expect.stringContaining("reopen it"),
    });

    // Removed meanwhile.
    await world.deals.delete("a", deal.id);
    await expect(world.approve(DEALS_ACTIONS, again)).rejects.toMatchObject({
      code: ErrorCodes.DEAL_NOT_FOUND,
    });
  });

  it("picks the action by the status asked: won direct, lost with approval, reopen direct", async () => {
    const reason = world.reasons.seed({ label: "Preço" });
    const deal = await create();
    const set = (args: Record<string, unknown>) =>
      call("deals_set_status", { dealId: deal.id, ...args });

    const lost = dataOf<Pending>(
      await set({ status: "LOST", lostReasonId: reason.id }),
    );
    expect(lost.status).toBe("pending_approval");
    expect(world.lastAction()).toMatchObject({
      kind: "lose_deal",
      status: "pending",
      title: "Marcar como perdido",
      summary: "Motivo: Preço",
      dealId: deal.id,
      targetLabel: "Ana",
      body: {
        blocks: [
          { type: "fields" },
          {
            items: [
              { label: "Para", value: "Perdido" },
              { label: "Motivo da perda", value: "Preço" },
            ],
          },
        ],
      },
    });
    expect(world.deals.rows.get(deal.id)?.status).toBe("OPEN");

    expect(dataOf<DealCardDTO>(await set({ status: "WON" }))).toMatchObject({
      status: "WON",
      stageId: world.done.id,
    });
    expect(world.lastAction()).toMatchObject({
      kind: "win_deal",
      status: "executed",
      title: "Marcar como ganho",
      summary: "Em aberto → Ganho",
    });

    // What the user is still asked no longer holds: the deal is closed.
    await expect(
      world.approve(DEALS_ACTIONS, lost.actionId),
    ).rejects.toMatchObject({
      message: expect.stringContaining("closed already"),
    });
    await expect(set({ status: "WON" })).rejects.toMatchObject({
      message: expect.stringContaining("closed already"),
    });

    expect(dataOf<DealCardDTO>(await set({ status: "OPEN" }))).toMatchObject({
      status: "OPEN",
      stageId: world.base.id,
    });
    expect(world.lastAction()).toMatchObject({
      kind: "reopen_deal",
      status: "executed",
      title: "Reabrir negócio",
    });
    await expect(set({ status: "OPEN" })).rejects.toMatchObject({
      message: "The deal is already open",
    });

    // Open again, the approval of the loss runs, with the reason's label.
    expect(await world.approve(DEALS_ACTIONS, lost.actionId)).toMatchObject({
      status: "LOST",
      lostReason: "Preço",
    });
    expect(types()).toEqual(
      expect.arrayContaining(["deal.won", "deal.reopened", "deal.lost"]),
    );
  });

  it("refuses a lost reason that is not the account's, or sent with another status", async () => {
    const deal = await create();
    await expect(
      call("deals_set_status", {
        dealId: deal.id,
        status: "LOST",
        lostReasonId: NOBODY,
      }),
    ).rejects.toMatchObject({ code: ErrorCodes.LOST_REASON_NOT_FOUND });
    await expect(
      call("deals_set_status", {
        dealId: deal.id,
        status: "WON",
        lostReasonId: NOBODY,
      }),
    ).rejects.toMatchObject({ name: "ZodError" });
  });

  it("removes a deal only after the user says yes", async () => {
    const deal = await create();
    const pending = dataOf<Pending>(
      await call("deals_delete", { dealId: deal.id }),
    );
    expect(pending.status).toBe("pending_approval");
    expect(world.deals.rows.has(deal.id)).toBe(true);
    expect(world.lastAction()).toMatchObject({
      kind: "remove_deal",
      status: "pending",
      title: "Remover da pipeline",
      summary: "Inbound › Base",
      dealId: deal.id,
      contactId: ana.id,
    });
    expect(await world.approve(DEALS_ACTIONS, pending.actionId)).toEqual({
      deleted: true,
    });
    expect(world.deals.rows.has(deal.id)).toBe(false);
    expect(types()).toContain("deal.removed");
    await expect(
      world.approve(DEALS_ACTIONS, pending.actionId),
    ).rejects.toMatchObject({ code: ErrorCodes.DEAL_NOT_FOUND });
  });

  it("passes a deal to another agent or to nobody", async () => {
    const closer = world.seedAgent("closer");
    world.seedAgent("off", { active: false });
    const deal = await create();
    const assign = (args: Record<string, unknown>) =>
      call("deals_assign", { dealId: deal.id, ...args });

    expect(dataOf(await assign({ to: "agent", agentKey: "closer" }))).toEqual({
      assignee: { type: "agent", id: closer.id, name: "closer", color: 0 },
    });
    expect(world.lastAction()).toMatchObject({
      kind: "deal_owner",
      status: "executed",
      title: "Trocar responsável",
      summary: "Para o agente closer",
      dealId: deal.id,
      targetLabel: "Ana",
      body: {
        blocks: [
          { type: "fields" },
          {
            items: [
              { label: "De", value: "sdr-bot" },
              { label: "Para", value: "Para o agente closer" },
            ],
          },
        ],
      },
    });
    expect(types().at(-1)).toBe("deal.assigned");

    await world.deals.assign("a", deal.id, {
      type: "agent",
      agentId: world.agent.id,
    });
    expect(dataOf(await assign({ to: "nobody" }))).toEqual({ assignee: null });
    expect(world.lastAction()).toMatchObject({ summary: "Sem responsável" });

    await expect(
      assign({ to: "agent", agentKey: "ghost" }),
    ).rejects.toMatchObject({ code: ErrorCodes.AGENT_NOT_FOUND });
    await expect(
      assign({ to: "agent", agentKey: "off" }),
    ).rejects.toMatchObject({ code: ErrorCodes.AGENT_INACTIVE });
    await expect(assign({ to: "agent" })).rejects.toMatchObject({
      name: "ZodError",
    });
    await expect(
      assign({ to: "user", agentKey: "closer" }),
    ).rejects.toMatchObject({ name: "ZodError" });
  });

  it("passes a deal to the user as a handoff that waits to be taken", async () => {
    const deal = await create();
    world.policy({ deal_owner: "blocked" });
    const [content] = await call("deals_assign", {
      dealId: deal.id,
      to: "user",
      reason: "O cliente pediu um humano",
    });
    const answer = JSON.parse((content as { text: string }).text) as {
      status: string;
      actionId: string;
    };
    expect(answer.status).toBe("handoff_open");
    // Only the handoff: no action of the policy ran, even a blocked one.
    expect(world.ai.actions.rows.at(-1)).toMatchObject({
      id: answer.actionId,
      kind: "handoff",
      status: "handoff_open",
      title: "Trocar responsável",
      summary: "Para o usuário",
      reason: "O cliente pediu um humano",
      dealId: deal.id,
      contactId: ana.id,
    });
    expect(
      world.ai.actions.rows.filter(({ kind }) => kind === "deal_owner"),
    ).toHaveLength(0);
    // It stays with the agent until the user takes it.
    expect(world.deals.rows.get(deal.id)?.assignee).toMatchObject({
      type: "agent",
      id: world.agent.id,
    });
  });

  it("edits a deal's value and tags, showing what changes", async () => {
    const vip = world.tags.seed({ label: "VIP" });
    world.deals.tags.set(vip.id, { id: vip.id, label: "VIP", color: "blue" });
    const deal = await create({ valueCents: 1000 });
    const updated = dataOf<DealCardDTO>(
      await call("deals_update", {
        dealId: deal.id,
        valueCents: 250000,
        tagIds: [vip.id],
      }),
    );
    expect(updated).toMatchObject({
      valueCents: 250000,
      dealTags: [{ id: vip.id, label: "VIP" }],
    });
    expect(world.lastAction()).toMatchObject({
      kind: "edit_deal",
      status: "executed",
      title: "Editar negócio",
      dealId: deal.id,
      body: {
        blocks: [
          { type: "fields" },
          {
            items: [
              { label: "Valor", value: "10.00 → 2500.00" },
              { label: "Tags", value: "(vazio) → VIP" },
            ],
          },
        ],
      },
    });

    await call("deals_update", { dealId: deal.id, valueCents: null });
    expect(world.deals.rows.get(deal.id)).toMatchObject({
      valueCents: null,
      tagIds: [vip.id],
    });
    await expect(
      call("deals_update", { dealId: deal.id }),
    ).rejects.toMatchObject({ name: "ZodError" });
    await expect(
      call("deals_update", { dealId: deal.id, tagIds: [NOBODY] }),
    ).rejects.toMatchObject({ code: ErrorCodes.TAG_NOT_FOUND });
  });

  it("saves the stages after an approval that says what is deleted", async () => {
    const deal = await create({ stageId: proposal.id });
    const pending = dataOf<Pending>(
      await call("pipelines_save_stages", {
        pipelineId: world.pipelineId,
        stages: [
          { id: stage.id, name: "Triagem", color: "teal" },
          { name: "Reunião", color: "green" },
        ],
      }),
    );
    expect(pending.status).toBe("pending_approval");
    expect(world.lastAction()).toMatchObject({
      kind: "edit_stages",
      status: "pending",
      title: "Editar etapas",
      summary: "Inbound",
      targetType: "pipeline",
      targetLabel: "Inbound",
      pipelineId: world.pipelineId,
      dealId: null,
      body: {
        blocks: [
          { type: "text" },
          { type: "list", items: ["Base", "Triagem", "Reunião", "Concluído"] },
          { type: "text" },
          { type: "list", items: ["Proposta (1 negócio)"] },
        ],
      },
    });

    const saved = (await world.approve(DEALS_ACTIONS, pending.actionId)) as {
      stages: { name: string }[];
    };
    expect(saved.stages.map(({ name }) => name)).toEqual([
      "Base",
      "Triagem",
      "Reunião",
      "Concluído",
    ]);
    expect(world.deals.rows.get(deal.id)?.stageId).toBe(world.base.id);

    // A stage that is gone since the agent read the pipeline.
    await expect(
      call("pipelines_save_stages", {
        pipelineId: world.pipelineId,
        stages: [{ id: proposal.id, name: "Proposta", color: "green" }],
      }),
    ).rejects.toMatchObject({ code: ErrorCodes.PIPELINE_STAGE_NOT_FOUND });
    await expect(
      call("pipelines_save_stages", { pipelineId: NOBODY, stages: [] }),
    ).rejects.toMatchObject({ code: ErrorCodes.PIPELINE_NOT_FOUND });
  });

  it("does not save over stages that changed since the agent read them", async () => {
    world.policy({ edit_stages: "approval" });
    const save = (expectedStageIds: string[]) =>
      call("pipelines_save_stages", {
        pipelineId: world.pipelineId,
        expectedStageIds,
        stages: [{ id: stage.id, name: "Triagem", color: "blue" }],
      });
    // Not what the pipeline has: one stage is missing from what it read.
    await expect(save([stage.id])).rejects.toMatchObject({
      message: expect.stringContaining("stages changed"),
    });
    // The fixed stages may come along, as pipelines_list gives them.
    const pending = dataOf<Pending>(
      await save([world.base.id, stage.id, proposal.id, world.done.id]),
    );
    expect(pending.status).toBe("pending_approval");

    // The user adds a stage before saying yes: the approval deletes nothing.
    await world.stages.save("a", world.pipelineId, [
      { id: stage.id, name: "Qualificação", color: "blue" },
      { id: proposal.id, name: "Proposta", color: "green" },
      { name: "Fechamento", color: "teal" },
    ]);
    await expect(
      world.approve(DEALS_ACTIONS, pending.actionId),
    ).rejects.toMatchObject({
      message: expect.stringContaining("stages changed"),
    });
    const names = (
      await world.stages.listByPipeline("a", world.pipelineId)
    ).map(({ name }) => name);
    expect(names).toContain("Fechamento");
  });

  it("asks first when deleting stages sends more than 50 deals back", async () => {
    world.policy({ edit_stages: "direct", import_deals: "direct" });
    const many = [];
    for (let index = 0; index < 51; index += 1) {
      many.push((await world.seedContact(`Contato ${index}`)).id);
    }
    await world.deals.importMany("a", world.pipelineId, proposal.id, many);
    const save = (stages: unknown[]) =>
      call("pipelines_save_stages", { pipelineId: world.pipelineId, stages });
    const keep = [
      { id: stage.id, name: "Qualificação", color: "blue" },
      { id: proposal.id, name: "Proposta", color: "green" },
    ];
    expect(dataOf<{ stages: unknown[] }>(await save(keep)).stages).toHaveLength(
      4,
    );
    expect(dataOf<Pending>(await save([keep[0]])).status).toBe(
      "pending_approval",
    );
  });

  it("creates a pipeline and a group once the user approves", async () => {
    const group = dataOf<Pending>(
      await call("pipeline_groups_create", {
        name: "Vendas",
        color: "blue",
        emoji: "🚀",
      }),
    );
    expect(world.lastAction()).toMatchObject({
      kind: "create_pipe",
      status: "pending",
      title: "Criar grupo",
      summary: "🚀 Vendas",
      targetType: "pipeline",
    });
    const created = (await world.approve(DEALS_ACTIONS, group.actionId)) as {
      id: string;
    };

    const pipeline = dataOf<Pending>(
      await call("pipelines_create", { name: "Outbound", groupId: created.id }),
    );
    expect(world.lastAction()).toMatchObject({
      kind: "create_pipe",
      title: "Criar origem",
      summary: "Outbound",
      body: {
        blocks: [
          {
            items: [
              { label: "Nome", value: "Outbound" },
              { label: "Grupo", value: "Vendas" },
            ],
          },
        ],
      },
    });
    expect(await world.approve(DEALS_ACTIONS, pipeline.actionId)).toMatchObject(
      {
        pipeline: { name: "Outbound", groupId: created.id },
        stages: [{ kind: "ENTRY" }, { kind: "EXIT" }],
      },
    );

    await expect(
      call("pipelines_create", { name: "Outro", groupId: NOBODY }),
    ).rejects.toMatchObject({ code: ErrorCodes.PIPELINE_GROUP_NOT_FOUND });
  });

  it("writes a note in a deal of its own, at once, and in no other", async () => {
    const deal = await create();
    const note = dataOf<DealNoteDTO>(
      await call("deals_notes_add", {
        dealId: deal.id,
        text: "  Quer proposta na segunda ",
      }),
    );
    expect(note).toMatchObject({
      dealId: deal.id,
      text: "Quer proposta na segunda",
    });
    expect(world.lastAction()).toMatchObject({
      kind: "deal_note",
      status: "executed",
      title: "Escrever nota no negócio",
      dealId: deal.id,
    });
    expect(world.recorder.events.at(-1)).toMatchObject({
      type: "deal.note_added",
      payload: { noteId: note.id },
      origin: { actor: { type: "agent", agentId: world.agent.id } },
    });

    const theirs = (await world.deals.create("a", {
      pipelineId: world.pipelineId,
      stageId: stage.id,
      contactId: ana.id,
      tagIds: [],
    }))!;
    const write = vi.spyOn(world.notes, "create");
    await expect(
      call("deals_notes_add", { dealId: theirs.id, text: "x" }),
    ).rejects.toThrow();
    expect(write).not.toHaveBeenCalled();
  });

  it("has no tool that edits or deletes a note", () => {
    expect(
      DEALS_ACTIONS.map(({ name }) => name).filter((name) =>
        name.includes("note"),
      ),
    ).toEqual(["deals_notes_add"]);
  });
});
