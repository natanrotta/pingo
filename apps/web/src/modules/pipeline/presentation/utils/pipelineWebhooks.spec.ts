import { describe, expect, it } from "vitest";
import type { PipelineStage } from "@/modules/pipeline/domain/entities/Pipeline";
import type { CustomFieldTemplate } from "@/modules/custom-fields";
import { suggestedKey, targetOf, type WebhookTarget } from "./webhookFields";
import {
  defaultStageId,
  hasProblems,
  newWebhookDraft,
  nextFreeField,
  samplePayload,
  sampleRequest,
  timeAgo,
  webhookDraftProblems,
  webhookSaveInput,
} from "./pipelineWebhooks";

const stage = (id: string, kind: PipelineStage["kind"]): PipelineStage => ({
  id,
  pipelineId: "p1",
  name: id,
  color: "blue",
  kind,
  position: 0,
});

describe("samplePayload", () => {
  it("keeps the contact's own field under a key a custom one also reads", () => {
    expect(
      samplePayload([
        { key: "telefone", field: "phone" },
        { key: "telefone", kind: "contact", templateId: "t", fieldId: "f" },
      ]),
    ).toEqual({ telefone: "+5548999998888" });
    expect(suggestedKey("Telefone", ["telefone", "telefone_2"])).toBe(
      "telefone_3",
    );
  });

  it("puts a sample value under each key, a dotted key into nested objects", () => {
    expect(
      samplePayload([
        { key: "lead.nome", field: "name" },
        { key: "lead.contato.tel", field: "phone" },
        { key: "email", field: "email" },
      ]),
    ).toEqual({
      lead: { nome: "Ana Souza", contato: { tel: "+5548999998888" } },
      email: "ana@exemplo.com",
    });
  });
});

const template: CustomFieldTemplate = {
  id: "m1",
  name: "Dados pessoais",
  description: null,
  appliesToContacts: false,
  appliesToDeals: false,
  isArchived: false,
  updatedAt: "2026-12-01T10:00:00.000Z",
  fields: (["MONETARY", "OPTION", "MULTI_OPTION", "DATE"] as const).map(
    (type) => ({
      id: type,
      label: type,
      type,
      isRequired: false,
      defaultValue: null,
      options: type.includes("OPTION")
        ? [
            { id: "old", label: "Antiga", isArchived: true },
            { id: "a", label: "Alta", isArchived: false },
          ]
        : [],
    }),
  ),
};
const custom = (
  fieldId: string,
  kind: "contact" | "deal" = "contact",
  templateId = "m1",
) => ({ kind, templateId, fieldId });

describe("custom fields", () => {
  it("has a sample of the type of each one, an option by its label", () => {
    expect(
      samplePayload(
        [...template.fields.map(({ id }) => id), "gone"].map((id) => ({
          key: id,
          ...custom(id),
        })),
        [template],
      ),
    ).toEqual({
      MONETARY: 1500.5,
      OPTION: "Alta",
      MULTI_OPTION: ["Alta"],
      DATE: "2026-01-31",
      gone: "Exemplo",
    });
  });

  const draft = {
    ...newWebhookDraft("p1", [stage("base", "ENTRY")]),
    name: "Site",
  };
  const withTargets = (...targets: (WebhookTarget | null)[]) => ({
    ...draft,
    rows: [
      ...draft.rows,
      ...targets.map((target, i) => ({ rowId: 10 + i, key: "k", target })),
    ],
  });

  it("asks for a field in every row, and not for one that was deleted", () => {
    const rows = withTargets(null, custom("DATE"), custom("gone"));
    expect(webhookDraftProblems(rows, "base", [template]).targetRowIds).toEqual(
      [10, 12],
    );
    // Until the models load, none is gone.
    expect(webhookDraftProblems(rows, "base").targetRowIds).toEqual([10]);
    expect(
      hasProblems(webhookDraftProblems(withTargets(null), "base", [])),
    ).toBe(true);
  });

  it("takes fields of at most 5 models in each record", () => {
    const of = (count: number, kind: "contact" | "deal") =>
      Array.from({ length: count }, (_, i) => custom(`f${i}`, kind, `m${i}`));
    expect(
      webhookDraftProblems(
        withTargets(...of(5, "contact"), ...of(5, "deal")),
        "base",
      ).fields,
    ).toBeUndefined();
    expect(
      webhookDraftProblems(withTargets(...of(6, "deal")), "base").fields,
    ).toBe("webhooks.form.errors.templates");
  });

  it("saves the ones of the deal only with a deal, and reads them back", () => {
    const full = withTargets(custom("DATE"), custom("DATE", "deal"));
    const lines = webhookSaveInput(full, "base").fields;
    expect(lines.slice(3)).toEqual([
      { key: "k", ...custom("DATE") },
      { key: "k", ...custom("DATE", "deal") },
    ]);
    expect(
      webhookSaveInput({ ...full, mode: "CONTACT" }, null).fields.slice(3),
    ).toEqual([{ key: "k", ...custom("DATE") }]);
    expect(targetOf(lines[4])).toEqual(custom("DATE", "deal"));
  });

  it("suggests a key from the name of the field", () => {
    expect(suggestedKey(" Data de Nascimento (dia) ")).toBe(
      "data_de_nascimento_dia",
    );
  });
});

describe("sampleRequest", () => {
  it("has the Authorization line only with a token", () => {
    const body = { email: "ana@exemplo.com" };
    expect(sampleRequest("https://x/api/hooks/wh_1", null, body)).toBe(
      'POST https://x/api/hooks/wh_1\nContent-Type: application/json\n\n{\n  "email": "ana@exemplo.com"\n}',
    );
    expect(
      sampleRequest("https://x/api/hooks/wh_1", "whsec_a", body),
    ).toContain("Authorization: Bearer whsec_a\nContent-Type");
  });
});

describe("drafts", () => {
  const stages = [
    stage("base", "ENTRY"),
    stage("qual", "CUSTOM"),
    stage("done", "EXIT"),
  ];

  it("starts a new webhook with a deal in the first stage after Base", () => {
    const draft = newWebhookDraft("p1", stages);
    expect(draft).toMatchObject({
      mode: "CONTACT_AND_DEAL",
      stageId: "qual",
      reuseContact: true,
      requireToken: false,
    });
    expect(draft.rows.map(({ key, target }) => [key, target])).toEqual([
      ["nome", { field: "name" }],
      ["telefone", { field: "phone" }],
      ["email", { field: "email" }],
    ]);
    expect(nextFreeField(draft.rows)).toBeNull();
    expect(
      defaultStageId([stage("base", "ENTRY"), stage("done", "EXIT")]),
    ).toBe("base");
  });

  it("asks for a name, a phone or an e-mail, every key and a stage", () => {
    const draft = {
      ...newWebhookDraft("p1", stages),
      rows: [{ rowId: 0, key: " ", target: { field: "name" as const } }],
    };
    const problems = webhookDraftProblems(draft, null);
    expect(problems).toEqual({
      name: "webhooks.form.errors.name",
      fields: "webhooks.form.errors.reachable",
      rowIds: [0],
      targetRowIds: [],
      stage: "webhooks.form.errors.stage",
    });
    expect(hasProblems(problems)).toBe(true);
    expect(
      hasProblems(
        webhookDraftProblems(
          { ...newWebhookDraft("p1", stages), name: "Site" },
          "qual",
        ),
      ),
    ).toBe(false);
  });

  it("sends no stage nor deal tags for a contact only, and the origin only when it moves", () => {
    const draft = {
      ...newWebhookDraft("p1", stages),
      name: " Site ",
      mode: "CONTACT" as const,
      dealTagIds: ["t1"],
    };
    expect(webhookSaveInput(draft, "qual", "p1")).toEqual({
      name: "Site",
      mode: "CONTACT",
      stageId: null,
      fields: [
        { key: "nome", field: "name" },
        { key: "telefone", field: "phone" },
        { key: "email", field: "email" },
      ],
      contactTagIds: [],
      dealTagIds: [],
      reuseContact: true,
      requireToken: false,
    });
    expect(
      webhookSaveInput({ ...draft, pipelineId: "p2" }, null, "p1").pipelineId,
    ).toBe("p2");
  });
});

describe("timeAgo", () => {
  it("says nothing under a minute, then minutes, hours and days", () => {
    const now = Date.parse("2026-12-10T12:00:00Z");
    expect(timeAgo("2026-12-10T11:59:30Z", now, "pt-BR")).toBeNull();
    expect(timeAgo("2026-12-10T11:18:00Z", now, "pt-BR")).toMatch(/42 min/);
    expect(timeAgo("2026-12-08T12:00:00Z", now, "en")).toMatch(/2 days/);
  });
});
