import {
  CreateDealDTOSchema,
  DealFilterDTOSchema,
  ImportDealsDTOSchema,
  ListDealsDTOSchema,
  MoveDealDTOSchema,
  PipelineContactsDTOSchema,
  SetDealTagsDTOSchema,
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
    expect(
      PipelineContactsDTOSchema.parse({ contactIds: [id, id] }).contactIds,
    ).toEqual([id]);
  });
});
