import type { z } from "zod";
import {
  MAX_DEAL_DESCRIPTION_LENGTH,
  MAX_DEAL_VALUE_CENTS,
  type CreateDealRequestDTO,
  type UpdateDealRequestDTO,
} from "@pingo/shared-types";
import {
  CreateDealDTOSchema,
  DealFilterDTOSchema,
  ImportDealsDTOSchema,
  ListDealsDTOSchema,
  MoveDealDTOSchema,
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

  it("creates with a value in whole cents and a description, both optional", () => {
    const base = { contactId: id, stageId: other };
    expect(
      CreateDealDTOSchema.parse({
        ...base,
        valueCents: 12_345,
        description: " <p>Oi</p> ",
      }),
    ).toMatchObject({ valueCents: 12_345, description: "<p>Oi</p>" });
    expect(CreateDealDTOSchema.parse(base)).not.toHaveProperty("valueCents");
    expect(
      CreateDealDTOSchema.parse({
        ...base,
        valueCents: null,
        description: null,
      }),
    ).toMatchObject({ valueCents: null, description: null });
    for (const valueCents of [-1, 1.5, MAX_DEAL_VALUE_CENTS + 1, "10"]) {
      expect(
        CreateDealDTOSchema.safeParse({ ...base, valueCents }).success,
      ).toBe(false);
    }
  });

  it("updates the value or the description, at least one, null clearing it", () => {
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
    expect(
      UpdateDealDTOSchema.parse({ description: "<p><em>Oi</em></p>" }),
    ).toEqual({ description: "<p><em>Oi</em></p>" });
    expect(UpdateDealDTOSchema.safeParse({}).success).toBe(false);
    expect(UpdateDealDTOSchema.safeParse({ valueCents: -1 }).success).toBe(
      false,
    );
    expect(
      UpdateDealDTOSchema.safeParse({ valueCents: 1, status: "WON" }).success,
    ).toBe(false);
  });

  it("makes a blank description none: empty, spaces or tags with no text", () => {
    for (const description of [
      "",
      "   ",
      "<p></p>",
      "<p> <br></p>",
      "<p>&nbsp;</p>",
    ]) {
      expect(UpdateDealDTOSchema.parse({ description })).toEqual({
        description: null,
      });
    }
  });

  it("takes a description of 20000 characters at most, after trimming", () => {
    const long = `<p>${"a".repeat(MAX_DEAL_DESCRIPTION_LENGTH - 7)}</p>`;
    expect(long).toHaveLength(MAX_DEAL_DESCRIPTION_LENGTH);
    expect(
      UpdateDealDTOSchema.parse({ description: ` ${long} ` }).description,
    ).toBe(long);
    expect(
      UpdateDealDTOSchema.safeParse({ description: `${long}a` }).success,
    ).toBe(false);
  });
});
