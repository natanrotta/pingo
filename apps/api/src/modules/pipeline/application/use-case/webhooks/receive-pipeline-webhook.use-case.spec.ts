import { SYSTEM_ORIGIN } from "@modules/activity/domain/value-object/actor";
import type { PipelineWebhookProps } from "@modules/pipeline/domain/entity/pipeline-webhook.entity";
import { InMemoryLostReasonsRepository } from "@modules/pipeline/test/in-memory-lost-reasons.repository";
import { fakeDealHistory } from "@modules/pipeline/test/fake-deal-history";
import { webhookWorld } from "@modules/pipeline/test/pipeline-world";
import { parsePhone } from "@modules/contacts/domain/value-object/phone";
import { InMemoryCustomFieldTemplatesRepository } from "@modules/custom-fields/test/in-memory-custom-field-templates.repository";
import { ErrorCodes } from "@shared/error/error-codes";
import { fakeContentCipher } from "@test/mocks";
import { LeadArrivalService } from "@modules/pipeline/application/service/lead-arrival.service";
import { fakeLeadAssignees } from "@modules/pipeline/test/fake-lead-assignees";
import { CreateDealUseCase } from "../deals/create-deal.use-case";
import { ReceivePipelineWebhookUseCase } from "./receive-pipeline-webhook.use-case";

const PUBLIC_ID = "wh_0123456789abcdef";

describe("ReceivePipelineWebhookUseCase", () => {
  const setup = async (overrides: Partial<PipelineWebhookProps> = {}) => {
    const world = await webhookWorld();
    const cipher = fakeContentCipher();
    const recorder = fakeDealHistory();
    const assignees = fakeLeadAssignees();
    world.deals.agents.set("ag-1", { accountId: "a", name: "SDR", color: 4 });
    const vip = world.tags.seed({ label: "VIP" });
    const hot = world.tags.seed({ label: "Quente" });
    const webhook = world.webhooks.seed({
      publicId: PUBLIC_ID,
      pipelineId: world.pipelineId,
      mode: "CONTACT_AND_DEAL",
      stageId: world.qualify.id,
      fields: [
        { key: "nome", field: "name" },
        { key: "lead.telefone", field: "phone" },
        { key: "email", field: "email" },
      ],
      contactTagIds: [vip.id],
      dealTagIds: [hot.id],
      ...overrides,
    });
    const createDeal = new CreateDealUseCase(
      world.deals,
      world.tags,
      new InMemoryLostReasonsRepository(),
      world.pipelines,
      world.stages,
      recorder.history,
      new InMemoryCustomFieldTemplatesRepository(),
    );
    const once = vi.fn();
    const sut = new ReceivePipelineWebhookUseCase(
      world.webhooks,
      world.contacts,
      world.tags,
      world.deals,
      world.stages,
      cipher,
      createDeal,
      world.customFields,
      new LeadArrivalService(world.deals, assignees, recorder.history),
      { once },
    );
    const receive = (payload: unknown, token: string | null = null) =>
      sut.execute({ publicId: PUBLIC_ID, token, payload });
    return {
      ...world,
      assignees,
      cipher,
      recorder,
      vip,
      hot,
      webhook,
      sut,
      once,
      receive,
    };
  };

  const lead = {
    nome: "Ana Souza",
    lead: { telefone: "(48) 99102-3381" },
    email: "Ana@Exemplo.com",
  };

  const codeOf = (promise: Promise<unknown>) =>
    promise.then(
      () => null,
      (error: { code: string }) => error.code,
    );

  it("scopes a provider submission key before any deal side effects", async () => {
    const { sut, once, deals } = await setup();
    once.mockResolvedValue({ dealId: "previous" });
    const input = { publicId: PUBLIC_ID, token: null, payload: lead };
    await expect(
      sut.execute({ ...input, idempotencyKey: "  " }),
    ).rejects.toThrow();
    expect(once).not.toHaveBeenCalled();
    expect(
      await sut.execute({ ...input, idempotencyKey: "sender-id" }),
    ).toEqual({ dealId: "previous" });
    expect(once).toHaveBeenCalledExactlyOnceWith(
      "a",
      PUBLIC_ID,
      "sender-id",
      lead,
      expect.any(Function),
    );
    expect(deals.rows.size).toBe(0);
  });
  it("makes the contact and an open deal at the top of the stage picked, with their tags", async () => {
    const { receive, contacts, deals, vip, hot, qualify, webhooks, webhook } =
      await setup();
    const receipt = await receive(lead);
    expect(receipt).toMatchObject({ contactCreated: true, dealCreated: true });

    const contact = await contacts.findById("a", receipt.contactId);
    expect(contact).toMatchObject({
      name: "Ana Souza",
      nameSource: "USER",
      email: "ana@exemplo.com",
      tagIds: [vip.id],
    });
    expect(contact?.phone?.e164).toBe("+5548991023381");
    expect(contacts.rows.get(receipt.contactId)?.source).toBe("WEBHOOK");

    expect(deals.rows.get(receipt.dealId!)).toMatchObject({
      stageId: qualify.id,
      status: "OPEN",
      contactId: receipt.contactId,
      tagIds: [hot.id],
    });
    expect(webhooks.rows.get(webhook.id)).toMatchObject({ receivedCount: 1 });
    expect(webhooks.rows.get(webhook.id)?.lastReceivedAt).toBeInstanceOf(Date);
  });

  it("writes `deal.created` in the history with no author, through the webhook", async () => {
    const { receive, recorder } = await setup();
    await receive(lead);
    expect(recorder.events).toEqual([
      expect.objectContaining({
        type: "deal.created",
        origin: { actor: null, source: "webhook" },
      }),
      expect.objectContaining({
        type: "lead.received",
        origin: { actor: null, source: "webhook" },
      }),
    ]);
  });

  describe("the assignee of the webhook, and the event of each lead", () => {
    const SDR = { type: "agent" as const, id: "ag-1", name: "SDR", color: 4 };
    const target = { type: "agent" as const, agentId: "ag-1" };
    const types = (events: { type: string }[]) =>
      events.map(({ type }) => type);

    it("gives the new deal to it, and tells the lead arrived", async () => {
      const { receive, deals, recorder, webhook } = await setup({
        assignee: SDR,
      });
      const { dealId, contactId } = await receive(lead);
      expect(deals.rows.get(dealId!)?.assignee).toEqual(SDR);
      expect(types(recorder.events)).toEqual([
        "deal.created",
        "deal.assigned",
        "lead.received",
      ]);
      expect(recorder.events.at(-1)).toMatchObject({
        accountId: "a",
        dealId,
        contactId,
        pipelineId: webhook.config.pipelineId,
        assignee: target,
        payload: {
          webhookId: webhook.id,
          webhookName: "Formulário",
          contact: "created",
          deal: "created",
          assignment: "assigned",
        },
      });
    });

    it("tells a lead that made nothing new, and takes the deal from nobody", async () => {
      const { receive, deals, recorder } = await setup({ assignee: SDR });
      const { dealId } = await receive(lead);
      deals.users.set("u-1", { accountId: "a", name: "Ana" });
      await deals.assign("a", dealId!, { type: "user", userId: "u-1" });
      recorder.events.length = 0;

      expect(await receive(lead)).toMatchObject({
        dealId,
        dealCreated: false,
        contactCreated: false,
      });
      expect(deals.rows.get(dealId!)?.assignee).toMatchObject({ id: "u-1" });
      expect(recorder.events).toEqual([
        expect.objectContaining({
          type: "lead.received",
          assignee: { type: "user", userId: "u-1" },
          payload: expect.objectContaining({
            contact: "reused",
            deal: "reused",
            assignment: "kept",
          }),
        }),
      ]);
    });

    it("takes the open deal that was with nobody", async () => {
      const { receive, deals, recorder, webhooks, webhook } = await setup();
      const { dealId } = await receive(lead);
      expect(recorder.events.at(-1)).toMatchObject({
        assignee: null,
        payload: { assignment: "none" },
      });
      await webhooks.setAssignee("a", webhook.id, target);
      recorder.events.length = 0;
      await receive(lead);
      expect(deals.rows.get(dealId!)?.assignee).toEqual(SDR);
      expect(types(recorder.events)).toEqual([
        "deal.assigned",
        "lead.received",
      ]);
      expect(recorder.events.at(-1)).toMatchObject({
        payload: { deal: "reused", assignment: "assigned" },
      });
    });

    it("never refuses a lead for an assignee that is off or gone", async () => {
      const { receive, deals, recorder, assignees } = await setup({
        assignee: SDR,
      });
      assignees.isAvailable.mockResolvedValue(false);
      const { dealId } = await receive(lead);
      expect(deals.rows.get(dealId!)?.assignee).toBeNull();
      expect(types(recorder.events)).toEqual(["deal.created", "lead.received"]);
      expect(recorder.events.at(-1)).toMatchObject({
        assignee: null,
        payload: { assignment: "unavailable" },
      });
    });

    it("tells the assignee of a lead that makes only a contact", async () => {
      const { receive, recorder } = await setup({
        mode: "CONTACT",
        stageId: null,
        assignee: SDR,
      });
      const { contactId } = await receive(lead);
      expect(recorder.events).toEqual([
        expect.objectContaining({
          type: "lead.received",
          contactId,
          dealId: null,
          assignee: target,
          payload: expect.objectContaining({
            deal: null,
            assignment: "assigned",
          }),
        }),
      ]);
    });
  });

  describe("custom fields", () => {
    const setupCustom = async (
      overrides: Partial<PipelineWebhookProps> = {},
    ) => {
      const world = await setup();
      const person = world.customTemplates.seed({
        appliesToContacts: true,
        fields: [{ id: "city", label: "Cidade", defaultValue: "Outra" }],
      });
      const sale = world.customTemplates.seed({
        fields: [{ id: "budget", label: "Orçamento", type: "MONETARY" }],
      });
      Object.assign(world.webhooks.rows.get(world.webhook.id)!, {
        fields: [
          { key: "email", field: "email" },
          {
            key: "cidade",
            kind: "contact",
            templateId: person.id,
            fieldId: "city",
          },
          {
            key: "lead.valor",
            kind: "deal",
            templateId: sale.id,
            fieldId: "budget",
          },
        ],
        ...overrides,
      });
      const valuesOf = async (kind: "contact" | "deal", id: string | null) =>
        Object.fromEntries(
          (await world.records.find({ kind, accountId: "a", id: id! }))
            ?.values ?? [],
        );
      return { ...world, valuesOf };
    };
    const form = {
      email: "ana@exemplo.com",
      cidade: "Floripa",
      lead: { valor: "1.500,00" },
    };

    it("fills the ones of the contact and of the deal it makes", async () => {
      const { receive, valuesOf } = await setupCustom();
      const receipt = await receive(form);
      expect(receipt.skippedKeys).toEqual([]);
      expect(await valuesOf("contact", receipt.contactId)).toEqual({
        city: "Floripa",
      });
      expect(await valuesOf("deal", receipt.dealId)).toEqual({
        budget: 150000,
      });
    });

    it("scopes a provider submission key before any deal side effects", async () => {
      const { sut, once, deals } = await setup();
      once.mockResolvedValue({ dealId: "previous" });
      const input = { publicId: PUBLIC_ID, token: null, payload: lead };
      await expect(
        sut.execute({ ...input, idempotencyKey: "  " }),
      ).rejects.toThrow();
      expect(once).not.toHaveBeenCalled();
      expect(
        await sut.execute({ ...input, idempotencyKey: "sender-id" }),
      ).toEqual({ dealId: "previous" });
      expect(once).toHaveBeenCalledExactlyOnceWith(
        "a",
        PUBLIC_ID,
        "sender-id",
        lead,
        expect.any(Function),
      );
      expect(deals.rows.size).toBe(0);
    });
    it("makes the contact and the deal even when no value fits", async () => {
      const { receive, valuesOf } = await setupCustom();
      const receipt = await receive({ ...form, lead: { valor: "a combinar" } });
      expect(receipt).toMatchObject({
        contactCreated: true,
        dealCreated: true,
        skippedKeys: ["lead.valor"],
      });
      expect(await valuesOf("deal", receipt.dealId)).toEqual({});
    });

    it("gives the reused contact and the deal it keeps only what they lack", async () => {
      const { receive, valuesOf } = await setupCustom();
      const first = await receive({ ...form, lead: {} });
      const again = await receive({ ...form, cidade: "Curitiba" });
      expect(again).toMatchObject({
        dealCreated: false,
        skippedKeys: ["cidade"],
      });
      expect(await valuesOf("contact", first.contactId)).toEqual({
        city: "Floripa",
      });
      expect(await valuesOf("deal", first.dealId)).toEqual({ budget: 150000 });
    });

    it("never loses the deal to a failure of the custom fields: sent again, it goes on", async () => {
      const { receive, valuesOf, records, deals } = await setupCustom();
      vi.spyOn(records, "saveValues").mockRejectedValueOnce(new Error("down"));
      await expect(receive(form)).rejects.toThrow("down");
      expect(deals.rows.size).toBe(1);
      const again = await receive(form);
      expect(again).toMatchObject({
        contactCreated: false,
        dealCreated: false,
      });
      expect(await valuesOf("deal", again.dealId)).toEqual({ budget: 150000 });
    });
  });

  it("makes only the contact in CONTACT", async () => {
    const { receive, deals } = await setup({ mode: "CONTACT", stageId: null });
    expect(await receive(lead)).toMatchObject({
      contactCreated: true,
      dealId: null,
      dealCreated: false,
    });
    expect(deals.rows.size).toBe(0);
  });

  it("names the contact after the e-mail, else the phone, when no name came", async () => {
    const { receive, contacts } = await setup({ mode: "CONTACT" });
    const byEmail = await receive({ email: "bia@exemplo.com" });
    expect(await contacts.findById("a", byEmail.contactId)).toMatchObject({
      name: "bia@exemplo.com",
      nameSource: "CHANNEL",
    });
    const byPhone = await receive({ lead: { telefone: 5548988887777 } });
    expect(await contacts.findById("a", byPhone.contactId)).toMatchObject({
      name: "+5548988887777",
      nameSource: "CHANNEL",
    });
  });

  it("reuses the live contact with the e-mail: fills what it lacks, adds the tags, keeps its open deal", async () => {
    const { receive, contacts, deals, vip, recorder } = await setup();
    const first = await receive({ email: "ana@exemplo.com" });
    const again = await receive(lead);
    expect(again).toEqual({
      contactId: first.contactId,
      contactCreated: false,
      dealId: first.dealId,
      dealCreated: false,
      skippedKeys: [],
    });
    const contact = await contacts.findById("a", first.contactId);
    expect(contact).toMatchObject({ name: "Ana Souza", tagIds: [vip.id] });
    expect(contact?.phone?.e164).toBe("+5548991023381");
    expect(deals.rows.size).toBe(1);
    expect(recorder.events.map(({ type }) => type)).toEqual([
      "deal.created",
      "lead.received",
      "lead.received",
    ]);
  });

  it("gives a reused contact a new deal when the one it had is closed", async () => {
    const { receive, deals } = await setup();
    const first = await receive(lead);
    await deals.changeStatus(
      "a",
      first.dealId!,
      { status: "WON", lostReason: null },
      new Date(),
    );
    const again = await receive(lead);
    expect(again.dealCreated).toBe(true);
    expect(again.dealId).not.toBe(first.dealId);
  });

  it("never renames a contact a person named", async () => {
    const { receive, contacts } = await setup({ mode: "CONTACT" });
    const made = await contacts.create({
      accountId: "a",
      name: "Ana (cliente)",
      nameSource: "USER",
      email: "ana@exemplo.com",
      phone: null,
      tagIds: [],
      source: "MANUAL",
      origin: SYSTEM_ORIGIN,
    });
    await receive(lead);
    expect((await contacts.findById("a", made.id))?.name).toBe("Ana (cliente)");
  });

  it("found by the phone with another e-mail: the phone is taken", async () => {
    const { receive, contacts } = await setup({ mode: "CONTACT" });
    await contacts.create({
      accountId: "a",
      name: "Outra",
      nameSource: "USER",
      email: "outra@exemplo.com",
      phone: parsePhone("+5548991023381"),
      tagIds: [],
      source: "MANUAL",
      origin: SYSTEM_ORIGIN,
    });
    expect(await codeOf(receive(lead))).toBe(ErrorCodes.CONTACT_PHONE_TAKEN);
  });

  it("without reuse, an e-mail or phone that a contact has is the usual 409", async () => {
    const { receive } = await setup({ reuseContact: false, mode: "CONTACT" });
    await receive(lead);
    expect(await codeOf(receive(lead))).toBe(ErrorCodes.CONTACT_EMAIL_TAKEN);
    expect(
      await codeOf(receive({ lead: { telefone: "+55 48 99102-3381" } })),
    ).toBe(ErrorCodes.CONTACT_PHONE_TAKEN);
  });

  it("skips the tags deleted since the webhook was saved", async () => {
    const { receive, contacts, deals, tags, vip, hot } = await setup();
    await tags.delete("a", vip.id);
    await tags.delete("a", hot.id);
    const receipt = await receive(lead);
    expect((await contacts.findById("a", receipt.contactId))?.tagIds).toEqual(
      [],
    );
    expect(deals.rows.get(receipt.dealId!)?.tagIds).toEqual([]);
  });

  it("puts the deal in the entry stage when the stage picked is gone", async () => {
    const { receive, deals, base, webhooks, webhook } = await setup();
    webhooks.rows.get(webhook.id)!.stageId = null;
    const receipt = await receive(lead);
    expect((await deals.findById("a", receipt.dealId!))?.stageId).toBe(base.id);
  });

  describe("refusals, in order, with nothing written", () => {
    it("an unknown or malformed public id is 404, and not looked up", async () => {
      const { sut, webhooks } = await setup();
      const lookup = vi.spyOn(webhooks, "findConfigInternal");
      expect(
        await codeOf(
          sut.execute({
            publicId: "wh_ZZZZZZZZZZZZZZZZ",
            token: null,
            payload: lead,
          }),
        ),
      ).toBe(ErrorCodes.PIPELINE_WEBHOOK_NOT_FOUND);
      expect(
        await codeOf(
          sut.execute({ publicId: "../etc", token: null, payload: lead }),
        ),
      ).toBe(ErrorCodes.PIPELINE_WEBHOOK_NOT_FOUND);
      expect(lookup).toHaveBeenCalledTimes(1);
    });

    it("a paused webhook is 409", async () => {
      const { receive, contacts } = await setup({ isActive: false });
      expect(await codeOf(receive(lead))).toBe(
        ErrorCodes.PIPELINE_WEBHOOK_PAUSED,
      );
      expect(contacts.rows.size).toBe(0);
    });

    it("a webhook with a token takes only that one, from the header or the query", async () => {
      const { receive, contacts } = await setup({
        sealedToken: fakeContentCipher().seal(
          `pipeline-webhook:${PUBLIC_ID}`,
          "whsec_right",
        ),
      });
      expect(await codeOf(receive(lead))).toBe(
        ErrorCodes.PIPELINE_WEBHOOK_TOKEN_INVALID,
      );
      expect(await codeOf(receive(lead, "whsec_wrong"))).toBe(
        ErrorCodes.PIPELINE_WEBHOOK_TOKEN_INVALID,
      );
      expect(contacts.rows.size).toBe(0);
      expect((await receive(lead, "whsec_right")).contactCreated).toBe(true);
    });

    it("a token sealed for another webhook opens for none", async () => {
      const { receive } = await setup({
        sealedToken: fakeContentCipher().seal(
          "pipeline-webhook:wh_other",
          "whsec_right",
        ),
      });
      expect(await codeOf(receive(lead, "whsec_right"))).toBe(
        ErrorCodes.PIPELINE_WEBHOOK_TOKEN_INVALID,
      );
    });

    it("a body that is not a JSON object is 422", async () => {
      const { receive } = await setup();
      for (const payload of [undefined, null, [lead], "text", 42]) {
        expect(await codeOf(receive(payload))).toBe(
          ErrorCodes.PIPELINE_WEBHOOK_PAYLOAD_INVALID,
        );
      }
    });

    it("neither a valid phone nor an e-mail is 422, and is not counted", async () => {
      const { receive, webhooks, webhook } = await setup();
      expect(
        await codeOf(
          receive({ nome: "Ana", lead: { telefone: "12" }, email: "x" }),
        ),
      ).toBe(ErrorCodes.PIPELINE_WEBHOOK_CONTACT_UNREACHABLE);
      expect(webhooks.rows.get(webhook.id)?.receivedCount).toBe(0);
    });

    it("a webhook paused or deleted behind a stale config is refused when counted", async () => {
      const { receive, webhooks, webhook, contacts } = await setup();
      const stale = webhook.config;
      vi.spyOn(webhooks, "findConfigInternal").mockResolvedValue(stale);
      await webhooks.setActive("a", webhook.id, false);
      expect(await codeOf(receive(lead))).toBe(
        ErrorCodes.PIPELINE_WEBHOOK_PAUSED,
      );
      await webhooks.delete("a", webhook.id);
      expect(await codeOf(receive(lead))).toBe(
        ErrorCodes.PIPELINE_WEBHOOK_NOT_FOUND,
      );
      expect(contacts.rows.size).toBe(0);
    });

    it("a deal webhook whose pipeline is gone is 404, with no contact made", async () => {
      const { receive, stages, contacts } = await setup();
      vi.spyOn(stages, "listByPipeline").mockResolvedValue([]);
      expect(await codeOf(receive(lead))).toBe(
        ErrorCodes.PIPELINE_WEBHOOK_NOT_FOUND,
      );
      expect(contacts.rows.size).toBe(0);
    });
  });
});
