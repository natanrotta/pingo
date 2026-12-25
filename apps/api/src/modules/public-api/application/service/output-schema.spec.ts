import {
  answerSchema,
  anything,
  flag,
  list,
  nullable,
  number,
  optional,
  record,
  text,
} from "./output-schema";

describe("output schema", () => {
  it("writes the JSON Schema of a record", () => {
    const deal = record({
      id: text,
      valueCents: nullable(number),
      tags: list(record({ label: text })),
      contact: nullable(record({ name: text })),
      stages: optional(list(text)),
      active: flag,
      assignee: anything,
    });
    expect(deal.schema).toEqual({
      type: "object",
      required: ["id", "valueCents", "tags", "contact", "active", "assignee"],
      properties: {
        id: { type: "string" },
        valueCents: { type: ["number", "null"] },
        tags: {
          type: "array",
          items: {
            type: "object",
            required: ["label"],
            properties: { label: { type: "string" } },
          },
        },
        contact: {
          anyOf: [
            {
              type: "object",
              required: ["name"],
              properties: { name: { type: "string" } },
            },
            { type: "null" },
          ],
        },
        stages: { type: "array", items: { type: "string" } },
        active: { type: "boolean" },
        assignee: {},
      },
    });
  });

  it("puts the answer under data, with room for the notice", () => {
    expect(answerSchema(list(text))).toEqual({
      type: "object",
      required: ["data"],
      properties: {
        notice: { type: "string" },
        data: { type: "array", items: { type: "string" } },
      },
    });
  });

  it("is one object per answer, so it is compiled once", () => {
    const names = list(text);
    expect(answerSchema(names)).toBe(answerSchema(names));
  });
});
