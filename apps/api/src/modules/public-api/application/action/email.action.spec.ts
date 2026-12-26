import { AI_ACTION_KINDS } from "@pingo/shared-types";
import {
  actionTextKeys,
  type ChannelsWorld,
  channelsWorld,
  dataOf,
  textOf,
  USER_EMAIL,
} from "@modules/public-api/test/channels-actions-harness";
import { ACCOUNT } from "@modules/email-marketing/test/email-campaign-world";
import { ErrorCodes } from "@shared/error/error-codes";
import { EMAIL_ACTIONS } from "./email.action";

const instances = vi.hoisted(() => new Map<unknown, unknown>());

vi.mock("tsyringe", async (importOriginal) => ({
  ...((await importOriginal()) as object),
  container: { resolve: (key: unknown) => instances.get(key) },
}));

const EMAIL_KINDS = AI_ACTION_KINDS.filter(({ group }) => group === "email");
const EVERYONE = { kind: "filter" };
const inAnHour = () => new Date(Date.now() + 60 * 60_000).toISOString();

interface Pending {
  status: string;
  actionId: string;
}

describe("EMAIL_ACTIONS", () => {
  let world: ChannelsWorld;
  const call = (name: string, args: unknown) =>
    world.call(EMAIL_ACTIONS, name, args);
  const statusOf = async (id: string) =>
    (await world.email.campaigns.findById(ACCOUNT, id))?.status;
  /** A draft for the account's three contacts. */
  const draft = async () =>
    (await world.email.campaign({ name: "Black Friday" })).id;
  const direct = () =>
    world.policy(
      Object.fromEntries(EMAIL_KINDS.map(({ key }) => [key, "direct"])),
    );

  beforeEach(async () => {
    world = await channelsWorld(instances);
    world.email.audience.add(3);
  });

  it("are the tools the catalog names for the e-mail", () => {
    expect(EMAIL_ACTIONS.map(({ name }) => name).sort()).toEqual(
      EMAIL_KINDS.flatMap(({ tools }) => [...tools]).sort(),
    );
  });

  it("have every text in the three languages, with the same keys", () => {
    const keys = actionTextKeys("pt-BR", ["email"]);
    expect(keys.length).toBeGreaterThan(40);
    expect(actionTextKeys("en", ["email"])).toEqual(keys);
    expect(actionTextKeys("es", ["email"])).toEqual(keys);
  });

  it("never shows a key in place of a text, and never the connection", async () => {
    world.policy(
      Object.fromEntries(EMAIL_KINDS.map(({ key }) => [key, "approval"])),
    );
    const templateId = world.email.template.id;
    const tag = world.tags.seed({ accountId: ACCOUNT, label: "VIP" });
    const sending = (await world.email.campaign({ action: "start" })).id;
    const paused = (await world.email.campaign({ action: "start" })).id;
    await world.email.campaigns.transition(ACCOUNT, paused, {
      from: ["SENDING"],
      to: "PAUSED",
      pausedReason: "user",
    });
    const campaignId = await draft();
    const calls: [string, unknown][] = [
      [
        "email_campaigns_create",
        {
          name: "Natal",
          templateId,
          audience: { kind: "filter", search: "pessoa", tagIds: [tag.id] },
        },
      ],
      ["email_campaigns_start", { campaignId }],
      ["email_campaigns_schedule", { campaignId, scheduledAt: inAnHour() }],
      ["email_campaigns_pause", { campaignId: sending }],
      ["email_campaigns_resume", { campaignId: paused }],
      ["email_campaigns_cancel", { campaignId }],
      ["email_templates_send_test", { templateId }],
      [
        "email_templates_create",
        { name: "Novo", subject: "Oi", html: "<p>Oi</p>" },
      ],
      ["email_templates_update", { templateId, html: "<p>Olá</p>" }],
      ["email_templates_delete", { templateId }],
    ];
    const answers: string[] = [];
    for (const [name, args] of calls) {
      answers.push(textOf(await call(name, args)));
    }

    expect(world.ai.actions.rows).toHaveLength(calls.length);
    expect(
      world.ai.actions.rows.every(({ status }) => status === "pending"),
    ).toBe(true);
    const written = JSON.stringify(
      world.ai.actions.rows.map(({ title, summary, body, targetLabel }) => ({
        title,
        summary,
        body,
        targetLabel,
      })),
    );
    expect(written).not.toMatch(/email\.|channels\.|\{\{/);
    expect(written).toContain("com uma das tags: VIP");
    expect(written + answers.join()).not.toMatch(
      /ms_stored_key|contato@cuidda\.digital|apiKey|fromEmail|dailyLimit/,
    );
  });

  it("creates a draft directly, with who it reaches in the history", async () => {
    world.email.audience.add(1, { email: null });
    const created = dataOf<{ id: string; status: string; recipients: number }>(
      await call("email_campaigns_create", {
        name: "Natal",
        templateId: world.email.template.id,
        audience: EVERYONE,
        reason: "Campanha de fim de ano",
      }),
    );

    expect(created).toMatchObject({ status: "DRAFT", recipients: 3 });
    expect(world.email.sendQueue.sends).toEqual([]);
    expect(world.lastAction()).toMatchObject({
      kind: "create_campaign",
      status: "executed",
      mode: "direct",
      title: "Criar campanha de e-mail (rascunho)",
      summary: "Natal · 3 destinatários",
      targetType: "campaign",
      targetLabel: "Natal",
      reason: "Campanha de fim de ano",
    });
    expect(JSON.stringify(world.lastAction()?.body)).toContain(
      "1 sem e-mail, 0 descadastrados",
    );
  });

  it("refuses a draft of a template or an audience that cannot be, and records nothing", async () => {
    await expect(
      call("email_campaigns_create", {
        name: "Natal",
        templateId: "3f1c2f0e-0000-4000-8000-000000000001",
        audience: EVERYONE,
      }),
    ).rejects.toMatchObject({ code: ErrorCodes.EMAIL_TEMPLATE_NOT_FOUND });
    await expect(
      call("email_campaigns_create", {
        name: "Natal",
        templateId: world.email.template.id,
        audience: EVERYONE,
        action: "start",
      }),
    ).rejects.toMatchObject({ name: "ZodError" });
    expect(world.ai.actions.rows).toHaveLength(0);
  });

  it("does not send a campaign before the user says yes", async () => {
    const campaignId = await draft();
    const asked = dataOf<Pending>(
      await call("email_campaigns_start", { campaignId }),
    );

    expect(asked.status).toBe("pending_approval");
    expect(await statusOf(campaignId)).toBe("DRAFT");
    expect(world.lastAction()).toMatchObject({
      kind: "send_campaign",
      status: "pending",
      mode: "approval",
      title: "Enviar campanha de e-mail",
      summary: "Black Friday · 3 destinatários · Agora",
      campaignId,
      targetType: "campaign",
      targetLabel: "Black Friday",
    });
    const body = JSON.stringify(world.lastAction()?.body);
    expect(body).toContain(world.email.template.subject);
    expect(body).toContain("Rascunho");

    await world.approve(EMAIL_ACTIONS, asked.actionId);
    expect(await statusOf(campaignId)).toBe("SENDING");
  });

  it("tells who approves how many get the e-mail without a variable", async () => {
    const { id: templateId } = world.email.templates.seed({
      accountId: ACCOUNT,
      subject: 'Oi, {{contato.telefone | "você"}}',
      html: "<p>{{contato.telefone}}</p>",
    });
    await call("email_campaigns_create", {
      name: "Natal",
      templateId,
      audience: EVERYONE,
    });
    const missing = "contato.telefone vazia para 3";
    expect(JSON.stringify(world.lastAction()?.body)).toContain(missing);

    const { id: campaignId } = await world.email.campaign({ templateId });
    await call("email_campaigns_start", { campaignId });
    expect(JSON.stringify(world.lastAction()?.body)).toContain(missing);
  });

  it("fails the approved send of a campaign that changed status meanwhile", async () => {
    const campaignId = await draft();
    const asked = dataOf<Pending>(
      await call("email_campaigns_start", { campaignId }),
    );
    await world.email.campaigns.cancel(ACCOUNT, campaignId, ["DRAFT"]);

    await expect(
      world.approve(EMAIL_ACTIONS, asked.actionId),
    ).rejects.toMatchObject({
      code: ErrorCodes.EMAIL_CAMPAIGN_INVALID_STATE,
      details: { status: "CANCELED" },
    });
    expect(await statusOf(campaignId)).toBe("CANCELED");
    expect(world.email.sendQueue.sends).toEqual([]);
  });

  it("refuses to send what has nobody to go to or is already going", async () => {
    const empty = (await world.email.campaign({ contactIds: ["nobody"] })).id;
    await expect(
      call("email_campaigns_start", { campaignId: empty }),
    ).rejects.toMatchObject({
      code: ErrorCodes.EMAIL_CAMPAIGN_AUDIENCE_EMPTY,
    });
    const sending = (await world.email.campaign({ action: "start" })).id;
    await expect(
      call("email_campaigns_start", { campaignId: sending }),
    ).rejects.toMatchObject({ code: ErrorCodes.EMAIL_CAMPAIGN_INVALID_STATE });
    expect(world.ai.actions.rows).toHaveLength(0);
  });

  it("schedules directly when the policy says so, inside the window only", async () => {
    direct();
    const campaignId = await draft();
    const scheduledAt = inAnHour();

    await expect(
      call("email_campaigns_schedule", {
        campaignId,
        scheduledAt: new Date(Date.now() + 60_000).toISOString(),
      }),
    ).rejects.toMatchObject({
      code: ErrorCodes.EMAIL_CAMPAIGN_SCHEDULE_INVALID,
    });
    expect(world.ai.actions.rows).toHaveLength(0);

    const scheduled = dataOf<{ status: string; scheduledAt: string }>(
      await call("email_campaigns_schedule", { campaignId, scheduledAt }),
    );
    expect(scheduled).toMatchObject({ status: "SCHEDULED", scheduledAt });
    expect(world.lastAction()).toMatchObject({
      kind: "send_campaign",
      status: "executed",
      title: "Agendar campanha de e-mail",
    });
    // When, as a person reads it: 08/12/2026, 14:30 (UTC).
    expect(world.lastAction()?.summary).toMatch(
      /· \d{2}\/\d{2}\/\d{4},? \d{2}:\d{2} \(UTC\)$/,
    );
  });

  it("pauses and resumes directly, each only from its status", async () => {
    const campaignId = (await world.email.campaign({ action: "start" })).id;

    await expect(
      call("email_campaigns_resume", { campaignId }),
    ).rejects.toMatchObject({ code: ErrorCodes.EMAIL_CAMPAIGN_INVALID_STATE });
    await call("email_campaigns_pause", { campaignId });
    expect(await statusOf(campaignId)).toBe("PAUSED");
    await call("email_campaigns_resume", { campaignId });
    expect(await statusOf(campaignId)).toBe("SENDING");
    expect(
      world.ai.actions.rows.map(({ kind, status, title }) => [
        kind,
        status,
        title,
      ]),
    ).toEqual([
      ["pause_campaign", "executed", "Pausar campanha de e-mail"],
      ["pause_campaign", "executed", "Retomar campanha de e-mail"],
    ]);
  });

  it("cancels only after the approval", async () => {
    const campaignId = (await world.email.campaign({ action: "start" })).id;
    const asked = dataOf<Pending>(
      await call("email_campaigns_cancel", { campaignId }),
    );

    expect(await statusOf(campaignId)).toBe("SENDING");
    expect(world.lastAction()).toMatchObject({
      kind: "cancel_campaign",
      status: "pending",
      campaignId,
    });
    await world.approve(EMAIL_ACTIONS, asked.actionId);
    expect(await statusOf(campaignId)).toBe("CANCELED");
    // Asked again: there is nothing left to cancel.
    await expect(
      world.approve(EMAIL_ACTIONS, asked.actionId),
    ).rejects.toMatchObject({ code: ErrorCodes.EMAIL_CAMPAIGN_INVALID_STATE });
  });

  it("refuses and records what the policy blocks", async () => {
    world.policy({ send_campaign: "blocked", create_template: "blocked" });
    const campaignId = await draft();

    await expect(
      call("email_campaigns_start", { campaignId }),
    ).rejects.toMatchObject({ code: ErrorCodes.AGENT_ACTION_BLOCKED });
    await expect(
      call("email_templates_create", {
        name: "Novo",
        subject: "Oi",
        html: "<p>Oi</p>",
      }),
    ).rejects.toMatchObject({ code: ErrorCodes.AGENT_ACTION_BLOCKED });
    expect(await statusOf(campaignId)).toBe("DRAFT");
    expect(world.email.templates.rows.size).toBe(1);
    expect(world.ai.actions.rows.map(({ status }) => status)).toEqual([
      "blocked",
      "blocked",
    ]);
  });

  it("sends a test to the account's user only, and does not say where", async () => {
    const templateId = world.email.template.id;
    const answer = textOf(
      await call("email_templates_send_test", { templateId }),
    );

    expect(
      dataOf(await call("email_templates_send_test", { templateId })),
    ).toEqual({ sent: true });
    expect(answer).not.toContain(USER_EMAIL);
    expect(world.users.findAccountUserId).toHaveBeenCalledWith(ACCOUNT);
    expect(world.email.provider.sent.map(({ email }) => email.to)).toEqual([
      USER_EMAIL,
      USER_EMAIL,
    ]);
    expect(world.lastAction()).toMatchObject({
      kind: "send_test",
      status: "executed",
      targetType: "template",
      result: { sent: true },
    });
    await expect(
      call("email_templates_send_test", { templateId, to: "x@x.com" }),
    ).rejects.toMatchObject({ name: "ZodError" });
  });

  it("fails a test when the account has no user to get it", async () => {
    world.users.findAccountUserId.mockResolvedValue(null);
    await expect(
      call("email_templates_send_test", {
        templateId: world.email.template.id,
      }),
    ).rejects.toMatchObject({ code: ErrorCodes.USER_NOT_FOUND });
    expect(world.email.provider.sent).toEqual([]);
    expect(world.lastAction()).toMatchObject({ status: "failed" });
  });

  it("creates, edits and deletes a template only after the approval", async () => {
    const created = dataOf<Pending>(
      await call("email_templates_create", {
        name: "Convite",
        subject: "Venha",
        html: "<style>p{color:red}</style><p>Oi, <b>tudo</b> bem?</p><script>x()</script>",
      }),
    );
    expect(world.email.templates.rows.size).toBe(1);
    expect(world.lastAction()).toMatchObject({
      kind: "create_template",
      status: "pending",
      title: "Criar template de e-mail",
      targetType: "template",
      targetLabel: "Convite",
    });
    // What the person approving reads: the words, not the markup.
    expect(world.lastAction()?.body?.blocks.at(-1)).toEqual({
      type: "text",
      text: "Oi, tudo bem?",
    });
    const saved = (await world.approve(EMAIL_ACTIONS, created.actionId)) as {
      id: string;
    };
    expect(world.email.templates.rows.get(saved.id)?.html).not.toContain(
      "<script",
    );
    expect(saved).not.toHaveProperty("html");

    const edited = dataOf<Pending>(
      await call("email_templates_update", {
        templateId: saved.id,
        subject: "Venha hoje",
      }),
    );
    expect(JSON.stringify(world.lastAction()?.body)).toContain(
      "Venha → Venha hoje",
    );
    expect(world.email.templates.rows.get(saved.id)?.subject).toBe("Venha");
    await world.approve(EMAIL_ACTIONS, edited.actionId);
    expect(world.email.templates.rows.get(saved.id)?.subject).toBe(
      "Venha hoje",
    );

    const removed = dataOf<Pending>(
      await call("email_templates_delete", { templateId: saved.id }),
    );
    expect(world.lastAction()).toMatchObject({
      kind: "delete_template",
      status: "pending",
    });
    await world.approve(EMAIL_ACTIONS, removed.actionId);
    expect(world.email.templates.rows.get(saved.id)?.deletedAt).not.toBeNull();
    // Approved twice: the template is gone, and so is the action.
    await expect(
      world.approve(EMAIL_ACTIONS, removed.actionId),
    ).rejects.toMatchObject({ code: ErrorCodes.EMAIL_TEMPLATE_NOT_FOUND });
  });

  it("edits a template directly when the policy says so", async () => {
    direct();
    const templateId = world.email.template.id;
    const edited = dataOf<{ id: string; name: string }>(
      await call("email_templates_update", { templateId, name: "Novo nome" }),
    );

    expect(edited).toMatchObject({ id: templateId, name: "Novo nome" });
    expect(edited).not.toHaveProperty("html");
    expect(world.lastAction()).toMatchObject({
      kind: "create_template",
      status: "executed",
      mode: "direct",
    });
    await expect(
      call("email_templates_update", { templateId }),
    ).rejects.toMatchObject({ name: "ZodError" });
  });
});
