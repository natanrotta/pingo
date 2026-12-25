import {
  SavePipelineWebhookDTOSchema,
  SetPipelineWebhookActiveDTOSchema,
  SetPipelineWebhookAssigneeDTOSchema,
  TestPipelineWebhookDTOSchema,
} from "./pipeline-webhook.dto";

const TAG = "6f1c2b9e-4a7d-4a8e-9f3b-2d6c1e0a5b7c";

const form = {
  name: "  Formulário do site ",
  mode: "CONTACT_AND_DEAL",
  stageId: "0b6a3a52-91f1-4f0c-8a77-7c2b7a2f8f10",
  fields: [
    { key: " lead.telefone ", field: "phone" },
    { key: "email", field: "email" },
  ],
  contactTagIds: [TAG, TAG],
  dealTagIds: [],
  reuseContact: true,
  requireToken: false,
};

describe("pipeline webhook DTOs", () => {
  it("trims the name and the keys, and drops a repeated tag", () => {
    const parsed = SavePipelineWebhookDTOSchema.parse(form);
    expect(parsed.name).toBe("Formulário do site");
    expect(parsed.fields[0]).toEqual({ key: "lead.telefone", field: "phone" });
    expect(parsed.contactTagIds).toEqual([TAG]);
  });

  it("refuses a blank or long name, a long key, an unknown field or mode, and extra keys", () => {
    const bad = (patch: object) =>
      SavePipelineWebhookDTOSchema.safeParse({ ...form, ...patch }).success;
    expect(bad({ name: "   " })).toBe(false);
    expect(bad({ name: "x".repeat(81) })).toBe(false);
    expect(bad({ name: "x".repeat(80) })).toBe(true);
    expect(bad({ fields: [{ key: "k".repeat(121), field: "phone" }] })).toBe(
      false,
    );
    expect(bad({ fields: [{ key: " ", field: "phone" }] })).toBe(false);
    expect(bad({ fields: [{ key: "k", field: "cpf" }] })).toBe(false);
    expect(bad({ mode: "DEAL" })).toBe(false);
    expect(bad({ contactTagIds: Array(21).fill(TAG) })).toBe(false);
    expect(bad({ accountId: TAG })).toBe(false);
    expect(bad({ requireToken: undefined })).toBe(false);
  });

  it("takes a custom field of the contact or of the deal, and no mix of the two shapes", () => {
    const custom = {
      key: " cidade ",
      kind: "contact",
      templateId: TAG,
      fieldId: TAG,
    };
    const parse = (line: object) =>
      SavePipelineWebhookDTOSchema.safeParse({ ...form, fields: [line] });
    expect(parse(custom).data?.fields).toEqual([{ ...custom, key: "cidade" }]);
    expect(parse({ ...custom, kind: "company" }).success).toBe(false);
    expect(parse({ ...custom, fieldId: "city" }).success).toBe(false);
    expect(parse({ ...custom, field: "name" }).success).toBe(false);
    const many = (length: number) =>
      SavePipelineWebhookDTOSchema.safeParse({
        ...form,
        fields: Array(length).fill(custom),
      }).success;
    expect(many(56)).toBe(true);
    expect(many(57)).toBe(false);
  });

  it("leaves the rules of the mapping to the use case (a repeated field still parses)", () => {
    expect(
      SavePipelineWebhookDTOSchema.safeParse({
        ...form,
        fields: [
          { key: "a", field: "email" },
          { key: "b", field: "email" },
        ],
      }).success,
    ).toBe(true);
  });

  it("takes a boolean to pause or resume", () => {
    expect(
      SetPipelineWebhookActiveDTOSchema.safeParse({ isActive: false }).success,
    ).toBe(true);
    expect(
      SetPipelineWebhookActiveDTOSchema.safeParse({ isActive: "no" }).success,
    ).toBe(false);
  });

  it("simulates a JSON object only", () => {
    const ok = (payload: unknown) =>
      TestPipelineWebhookDTOSchema.safeParse({ payload }).success;
    expect(ok({ lead: { email: "a@b.co" } })).toBe(true);
    expect(ok([1, 2])).toBe(false);
    expect(ok("text")).toBe(false);
    expect(ok(null)).toBe(false);
  });
});

describe("SetPipelineWebhookAssigneeDTOSchema", () => {
  const id = "3f0c2a5e-0000-4000-8000-000000000001";
  const ok = (assignee: unknown) =>
    SetPipelineWebhookAssigneeDTOSchema.safeParse({ assignee }).success;

  it("takes an agent, a member or nobody, and no mix of them", () => {
    expect(ok({ type: "agent", agentId: id })).toBe(true);
    expect(ok({ type: "user", userId: id })).toBe(true);
    expect(ok(null)).toBe(true);
    expect(ok(undefined)).toBe(false);
    expect(ok({ type: "agent", userId: id })).toBe(false);
    expect(ok({ type: "user", userId: id, agentId: id })).toBe(false);
    expect(ok({ type: "agent", agentId: "sdr" })).toBe(false);
  });
});
