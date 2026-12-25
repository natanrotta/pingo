import type { z } from "zod";
import {
  MAX_DEAL_NOTE_LENGTH,
  MAX_DEAL_VALUE_CENTS,
  type CreateDealRequestDTO,
  type DealFilterDTO,
  type SetAssigneeRequestDTO,
  type UpdateDealRequestDTO,
} from "@pingo/shared-types";
import {
  CreateDealDTOSchema,
  CreateDealNoteDTOSchema,
  DealFilterDTOSchema,
  ImportDealsDTOSchema,
  ListDealsDTOSchema,
  MoveDealDTOSchema,
  SetDealAssigneeDTOSchema,
  SetDealTagsDTOSchema,
  UpdateDealDTOSchema,
  UpdateDealStatusDTOSchema,
} from "./deal.dto";

const id = "0b6f1c1e-5d1a-4c55-9a43-1f2d3e4f5a6b";
const other = "1c7f2d2f-6e2b-4d66-8b54-2a3e4f5a6b7c";

describe("deal DTOs", () => {
  it("reads a filter, each tag and status once", () => {
    expect(
      DealFilterDTOSchema.parse({
        search: "  joão ",
        tagIds: [id, id],
        statuses: ["OPEN", "OPEN", "WON"],
      }),
    ).toEqual({ search: "joão", tagIds: [id], statuses: ["OPEN", "WON"] });
    expect(DealFilterDTOSchema.safeParse({ statuses: ["DONE"] }).success).toBe(
      false,
    );
    expect(DealFilterDTOSchema.safeParse({ extra: 1 }).success).toBe(false);
  });

  it("pages a column 30 at a time in manual order unless told otherwise", () => {
    expect(ListDealsDTOSchema.parse({ stageId: id })).toMatchObject({
      sort: "manual",
      limit: 30,
    });
    expect(
      ListDealsDTOSchema.safeParse({ stageId: id, limit: 31 }).success,
    ).toBe(false);
    expect(
      ListDealsDTOSchema.safeParse({ stageId: id, sort: "newest" }).success,
    ).toBe(false);
    expect(ListDealsDTOSchema.safeParse({}).success).toBe(false);
  });

  it("creates an open deal with no tags by default, lost with a reason's id", () => {
    expect(
      CreateDealDTOSchema.parse({ contactId: id, stageId: other }),
    ).toEqual({ contactId: id, stageId: other, status: "OPEN", tagIds: [] });
    expect(
      CreateDealDTOSchema.parse({
        contactId: id,
        stageId: other,
        status: "LOST",
        lostReasonId: other,
      }).lostReasonId,
    ).toBe(other);
    expect(
      UpdateDealStatusDTOSchema.safeParse({
        status: "LOST",
        lostReasonId: "Preço",
      }).success,
    ).toBe(false);
    expect(
      UpdateDealStatusDTOSchema.safeParse({
        status: "LOST",
        lostReason: "Preço",
      }).success,
    ).toBe(false);
    expect(
      UpdateDealStatusDTOSchema.safeParse({ status: "LOST", lostReasonId: id })
        .success,
    ).toBe(true);
  });

  it("sets the deal's tags, all of them, each once", () => {
    expect(SetDealTagsDTOSchema.parse({ tagIds: [id, other, id] })).toEqual({
      tagIds: [id, other],
    });
    expect(SetDealTagsDTOSchema.safeParse({ tagIds: ["nope"] }).success).toBe(
      false,
    );
    expect(SetDealTagsDTOSchema.safeParse({}).success).toBe(false);
  });

  it("moves to a stage, between the neighbours the client saw", () => {
    expect(MoveDealDTOSchema.parse({ stageId: id, beforeId: other })).toEqual({
      stageId: id,
      beforeId: other,
    });
    expect(MoveDealDTOSchema.parse({ stageId: id })).toEqual({ stageId: id });
    expect(
      MoveDealDTOSchema.safeParse({ stageId: id, position: "a0" }).success,
    ).toBe(false);
    expect(MoveDealDTOSchema.safeParse({ stageId: "nope" }).success).toBe(
      false,
    );
  });

  it("imports picked contacts (each once, up to 500) or a filter of the base", () => {
    expect(
      ImportDealsDTOSchema.parse({ stageId: id, contactIds: [other, other] }),
    ).toEqual({ stageId: id, contactIds: [other] });
    expect(
      ImportDealsDTOSchema.parse({ stageId: id, filter: { search: " ana " } }),
    ).toEqual({ stageId: id, filter: { search: "ana", tagMatch: "any" } });
    expect(
      ImportDealsDTOSchema.safeParse({ stageId: id, contactIds: [] }).success,
    ).toBe(false);
    expect(
      ImportDealsDTOSchema.safeParse({
        stageId: id,
        contactIds: Array.from({ length: 501 }, () => other),
      }).success,
    ).toBe(false);
    expect(
      ImportDealsDTOSchema.safeParse({
        stageId: id,
        contactIds: [other],
        filter: {},
      }).success,
    ).toBe(false);
  });

  it("matches the wire contract", () => {
    expectTypeOf<
      z.input<typeof CreateDealDTOSchema>
    >().toEqualTypeOf<CreateDealRequestDTO>();
    expectTypeOf<
      z.input<typeof UpdateDealDTOSchema>
    >().toEqualTypeOf<UpdateDealRequestDTO>();
  });

  it("creates with an optional value in whole cents", () => {
    const base = { contactId: id, stageId: other };
    expect(CreateDealDTOSchema.parse(base)).not.toHaveProperty("valueCents");
    for (const valueCents of [12_345, null]) {
      expect(CreateDealDTOSchema.parse({ ...base, valueCents })).toMatchObject({
        valueCents,
      });
    }
    for (const valueCents of [-1, 1.5, MAX_DEAL_VALUE_CENTS + 1, "10"]) {
      expect(
        CreateDealDTOSchema.safeParse({ ...base, valueCents }).success,
      ).toBe(false);
    }
  });

  it("requires a value on update, with null clearing it", () => {
    expect(UpdateDealDTOSchema.parse({ valueCents: 0 })).toEqual({
      valueCents: 0,
    });
    expect(
      UpdateDealDTOSchema.parse({ valueCents: MAX_DEAL_VALUE_CENTS })
        .valueCents,
    ).toBe(MAX_DEAL_VALUE_CENTS);
    expect(UpdateDealDTOSchema.parse({ valueCents: null })).toEqual({
      valueCents: null,
    });
    expect(UpdateDealDTOSchema.safeParse({}).success).toBe(false);
    expect(UpdateDealDTOSchema.safeParse({ valueCents: -1 }).success).toBe(
      false,
    );
    expect(
      UpdateDealDTOSchema.safeParse({ valueCents: 1, status: "WON" }).success,
    ).toBe(false);
  });

  it("rejects the removed description on create and update", () => {
    const input = { valueCents: 100, description: "Legacy" };
    expect(
      CreateDealDTOSchema.safeParse({ contactId: id, stageId: other, ...input })
        .success,
    ).toBe(false);
    expect(UpdateDealDTOSchema.safeParse(input).success).toBe(false);
  });

  it("filters by who a deal is with: any user, nobody or one agent", () => {
    for (const assignee of ["user", "none", { agentId: id }] as const) {
      expect(DealFilterDTOSchema.parse({ assignee })).toEqual({ assignee });
      expect(
        ListDealsDTOSchema.parse({ stageId: id, assignee }).assignee,
      ).toEqual(assignee);
    }
    for (const assignee of [
      "agent",
      null,
      {},
      { agentId: "x" },
      { agentId: id, extra: 1 },
    ]) {
      expect(DealFilterDTOSchema.safeParse({ assignee }).success).toBe(false);
    }
    expectTypeOf<
      z.input<typeof DealFilterDTOSchema>
    >().toEqualTypeOf<DealFilterDTO>();
  });

  it("gives a deal to the session's user, to an agent by its id, or to nobody", () => {
    for (const assignee of [
      { type: "user" },
      { type: "agent", agentId: id },
      null,
    ]) {
      expect(SetDealAssigneeDTOSchema.parse({ assignee })).toEqual({
        assignee,
      });
    }
    for (const body of [
      {},
      { assignee: { type: "agent" } },
      { assignee: { type: "agent", agentId: "x" } },
      { assignee: { type: "user", userId: id } },
      { assignee: { type: "nobody" } },
      { assignee: null, extra: 1 },
    ]) {
      expect(SetDealAssigneeDTOSchema.safeParse(body).success).toBe(false);
    }
    expectTypeOf<
      z.input<typeof SetDealAssigneeDTOSchema>
    >().toEqualTypeOf<SetAssigneeRequestDTO>();
  });

  it("reads a note without what is around it, neither empty nor too long", () => {
    const read = (text: unknown) =>
      CreateDealNoteDTOSchema.safeParse({ text }).data?.text;
    expect(read("  Quer <b>proposta</b>\nna segunda ")).toBe(
      "Quer <b>proposta</b>\nna segunda",
    );
    expect(read("x".repeat(MAX_DEAL_NOTE_LENGTH))).toHaveLength(
      MAX_DEAL_NOTE_LENGTH,
    );
    for (const text of ["", "  \n ", "x".repeat(MAX_DEAL_NOTE_LENGTH + 1), 1])
      expect(read(text)).toBeUndefined();
    expect(
      CreateDealNoteDTOSchema.safeParse({ text: "x", author: "u2" }).success,
    ).toBe(false);
  });
});
