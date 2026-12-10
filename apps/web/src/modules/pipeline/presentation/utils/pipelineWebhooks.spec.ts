import { describe, expect, it } from "vitest";
import type { PipelineStage } from "@/modules/pipeline/domain/entities/Pipeline";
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
    expect(draft.rows.map(({ key, field }) => [key, field])).toEqual([
      ["nome", "name"],
      ["telefone", "phone"],
      ["email", "email"],
    ]);
    expect(nextFreeField(draft.rows)).toBeNull();
    expect(
      defaultStageId([stage("base", "ENTRY"), stage("done", "EXIT")]),
    ).toBe("base");
  });

  it("asks for a name, a phone or an e-mail, every key and a stage", () => {
    const draft = {
      ...newWebhookDraft("p1", stages),
      rows: [{ rowId: 0, key: " ", field: "name" as const }],
    };
    const problems = webhookDraftProblems(draft, null);
    expect(problems).toEqual({
      name: "webhooks.form.errors.name",
      fields: "webhooks.form.errors.reachable",
      rowIds: [0],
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
