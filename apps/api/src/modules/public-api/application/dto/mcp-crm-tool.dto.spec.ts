import {
  ContactsDeleteArgsSchema,
  ContactsTagArgsSchema,
  ContactsUpdateArgsSchema,
  DealsAssignArgsSchema,
  DealsCreateArgsSchema,
  DealsImportArgsSchema,
  DealsListArgsSchema,
  DealsLostReasonsArgsSchema,
  DealsMoveArgsSchema,
  DealsSetStatusArgsSchema,
  DealsUpdateArgsSchema,
  PipelinesSaveStagesArgsSchema,
  TagsUpdateArgsSchema,
} from "./mcp-crm-tool.dto";

const A = "7c1a1f0e-9d0b-4a53-8f39-3f0f1c1d2e3f";
const B = "0b0f4f5e-2a3b-4c4d-9e5f-6a7b8c9d0e1f";

const ok =
  (schema: { safeParse(value: unknown): { success: boolean } }) =>
  (value: unknown): boolean =>
    schema.safeParse(value).success;

describe("mcp-crm-tool.dto", () => {
  it("contacts_update needs the contact and something to change, and never the avatar", () => {
    const valid = ok(ContactsUpdateArgsSchema);
    expect(valid({ contactId: A, name: "Ana" })).toBe(true);
    expect(valid({ contactId: A, email: null })).toBe(true);
    expect(valid({ contactId: A, phone: { number: "48991023381" } })).toBe(
      true,
    );
    expect(valid({ contactId: A })).toBe(false);
    expect(valid({ name: "Ana" })).toBe(false);
    expect(valid({ contactId: A, avatarRef: "avatar-01" })).toBe(false);
    expect(valid({ contactId: "ana", name: "Ana" })).toBe(false);
  });

  it("contacts_tag and contacts_delete take each contact once", () => {
    expect(
      ContactsTagArgsSchema.parse({ contactIds: [A, A, B], tagId: A }),
    ).toEqual({ contactIds: [A, B], tagId: A });
    expect(ok(ContactsTagArgsSchema)({ contactIds: [A] })).toBe(false);
    expect(
      ok(ContactsTagArgsSchema)({
        contactIds: [A],
        tagId: A,
        action: "addTag",
      }),
    ).toBe(false);
    expect(ok(ContactsDeleteArgsSchema)({ contactIds: [] })).toBe(false);
    expect(
      ok(ContactsDeleteArgsSchema)({
        contactIds: Array.from({ length: 501 }, () => A),
      }),
    ).toBe(false);
  });

  it("tags_update needs the tag and a label or a color", () => {
    const valid = ok(TagsUpdateArgsSchema);
    expect(valid({ tagId: A, label: "VIP" })).toBe(true);
    expect(valid({ tagId: A, color: "blue" })).toBe(true);
    expect(valid({ tagId: A })).toBe(false);
    expect(valid({ tagId: A, color: "magenta" })).toBe(false);
    expect(valid({ label: "VIP" })).toBe(false);
  });

  it("deals_list names a stage, and `me` is one more assignee", () => {
    expect(
      DealsListArgsSchema.parse({ pipelineId: A, stageId: B, assignee: "me" }),
    ).toMatchObject({ assignee: "me", limit: 30 });
    expect(
      DealsListArgsSchema.parse({ pipelineId: A, stageId: B }).sort,
    ).toBeUndefined();
    expect(
      DealsListArgsSchema.parse({
        pipelineId: A,
        contactId: B,
        stoppedDays: 7,
        sort: "longestInStage",
      }),
    ).toMatchObject({ contactId: B, stoppedDays: 7, sort: "longestInStage" });
    const valid = ok(DealsListArgsSchema);
    expect(valid({ pipelineId: A, stageId: B, assignee: "user" })).toBe(true);
    expect(valid({ pipelineId: A, stageId: B, assignee: { agentId: A } })).toBe(
      true,
    );
    expect(valid({ pipelineId: A, stageId: B, assignee: "you" })).toBe(false);
    expect(valid({ stageId: B })).toBe(false);
    expect(valid({ pipelineId: A })).toBe(true);
    expect(valid({ pipelineId: A, stoppedDays: -1 })).toBe(false);
    expect(valid({ pipelineId: A, stoppedDays: 1.5 })).toBe(false);
    expect(valid({ pipelineId: A, contactId: "ana" })).toBe(false);
    expect(valid({ pipelineId: A, sort: "newest" })).toBe(false);
    expect(valid({ pipelineId: A, stageId: B, statuses: ["GONE"] })).toBe(
      false,
    );
  });

  it("deals_lost_reasons reads a blank search as none", () => {
    expect(DealsLostReasonsArgsSchema.parse({ search: "  " })).toMatchObject({
      search: undefined,
    });
  });

  it("deals_create is always an open deal", () => {
    const valid = ok(DealsCreateArgsSchema);
    const deal = { pipelineId: A, stageId: B, contactId: A };
    expect(DealsCreateArgsSchema.parse(deal)).toEqual({ ...deal, tagIds: [] });
    expect(valid({ ...deal, valueCents: 1000, description: "<p>x</p>" })).toBe(
      true,
    );
    expect(valid({ ...deal, status: "WON" })).toBe(false);
    expect(valid({ ...deal, lostReasonId: A })).toBe(false);
    expect(valid({ ...deal, valueCents: 1.5 })).toBe(false);
    expect(valid({ stageId: B, contactId: A })).toBe(false);
  });

  it("deals_import takes contacts or a filter, never both or neither", () => {
    const valid = ok(DealsImportArgsSchema);
    const place = { pipelineId: A, stageId: B };
    expect(valid({ ...place, contactIds: [A] })).toBe(true);
    expect(DealsImportArgsSchema.parse({ ...place, filter: {} })).toEqual({
      ...place,
      filter: { tagMatch: "any" },
    });
    expect(valid(place)).toBe(false);
    expect(valid({ ...place, contactIds: [A], filter: {} })).toBe(false);
    expect(valid({ ...place, contactIds: [] })).toBe(false);
    expect(valid({ ...place, filter: { email: "with" } })).toBe(false);
  });

  it("deals_move may say where the deal was seen", () => {
    const valid = ok(DealsMoveArgsSchema);
    expect(valid({ dealId: A, stageId: B })).toBe(true);
    expect(valid({ dealId: A, stageId: B, fromStageId: A })).toBe(true);
    expect(valid({ dealId: A })).toBe(false);
    expect(valid({ dealId: A, stageId: B, beforeId: A })).toBe(false);
  });

  it("deals_set_status takes a reason only with LOST", () => {
    const valid = ok(DealsSetStatusArgsSchema);
    expect(valid({ dealId: A, status: "WON" })).toBe(true);
    expect(valid({ dealId: A, status: "LOST" })).toBe(true);
    expect(valid({ dealId: A, status: "LOST", lostReasonId: B })).toBe(true);
    expect(valid({ dealId: A, status: "WON", lostReasonId: B })).toBe(false);
    expect(valid({ dealId: A, status: "OPEN", lostReasonId: B })).toBe(false);
    expect(valid({ dealId: A, status: "CLOSED" })).toBe(false);
  });

  it("deals_assign names an agent's key only when it goes to an agent", () => {
    const valid = ok(DealsAssignArgsSchema);
    expect(valid({ dealId: A, to: "agent", agentKey: "sdr-bot" })).toBe(true);
    expect(valid({ dealId: A, to: "user" })).toBe(true);
    expect(valid({ dealId: A, to: "nobody" })).toBe(true);
    expect(valid({ dealId: A, to: "agent" })).toBe(false);
    expect(valid({ dealId: A, to: "user", agentKey: "sdr-bot" })).toBe(false);
    expect(valid({ dealId: A, to: "agent", agentKey: "SDR Bot" })).toBe(false);
    expect(valid({ dealId: A, to: "team" })).toBe(false);
  });

  it("deals_update needs something to change; blank text clears the description", () => {
    const valid = ok(DealsUpdateArgsSchema);
    expect(valid({ dealId: A, valueCents: null })).toBe(true);
    expect(valid({ dealId: A, tagIds: [] })).toBe(true);
    expect(valid({ dealId: A })).toBe(false);
    expect(valid({ dealId: A, valueCents: -1 })).toBe(false);
    expect(
      DealsUpdateArgsSchema.parse({ dealId: A, description: "<p></p>" }),
    ).toEqual({ dealId: A, description: null });
    expect(DealsUpdateArgsSchema.parse({ dealId: A, tagIds: [A, A] })).toEqual({
      dealId: A,
      tagIds: [A],
    });
  });

  it("pipelines_save_stages sends a stage once", () => {
    const valid = ok(PipelinesSaveStagesArgsSchema);
    const stage = { name: "Proposta", color: "blue" };
    expect(valid({ pipelineId: A, stages: [] })).toBe(true);
    expect(valid({ pipelineId: A, stages: [{ ...stage, id: B }, stage] })).toBe(
      true,
    );
    expect(
      valid({
        pipelineId: A,
        stages: [
          { ...stage, id: B },
          { ...stage, id: B },
        ],
      }),
    ).toBe(false);
    expect(valid({ stages: [stage] })).toBe(false);
    expect(
      PipelinesSaveStagesArgsSchema.parse({
        pipelineId: A,
        expectedStageIds: [B, B],
        stages: [],
      }),
    ).toEqual({ pipelineId: A, expectedStageIds: [B], stages: [] });
    expect(valid({ pipelineId: A, expectedStageIds: ["x"], stages: [] })).toBe(
      false,
    );
    expect(valid({ pipelineId: A, stages: [{ name: "Sem cor" }] })).toBe(false);
  });
});
