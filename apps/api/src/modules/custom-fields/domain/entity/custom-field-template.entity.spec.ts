import { makeTemplate } from "@modules/custom-fields/test/custom-field.factory";

describe("CustomFieldTemplate", () => {
  const template = makeTemplate({
    fields: [{ id: "f1" }, { id: "f2", isDeleted: true }],
  });

  it("shows only the fields it has now", () => {
    expect(template.toJSON()).toEqual({
      id: "template-1",
      name: "Dados pessoais",
      description: null,
      appliesToContacts: false,
      appliesToDeals: false,
      updatedAt: "2026-12-24T12:00:00.000Z",
      fields: [
        {
          id: "f1",
          label: "Observação",
          type: "TEXT",
          options: [],
          isRequired: false,
          defaultValue: null,
        },
      ],
    });
    expect(template.allFields).toHaveLength(2);
  });

  it("says how much it is used", () => {
    const detail = template.toDetail({
      answers: new Map([["f1", 3]]),
      contactCount: 2,
      dealCount: 1,
    });
    expect(detail).toMatchObject({ contactCount: 2, dealCount: 1 });
    expect(detail.fields[0]?.answerCount).toBe(3);
  });
});
