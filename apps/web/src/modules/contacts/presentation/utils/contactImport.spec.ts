import {
  contactImportTemplate,
  ignoredColumns,
  isIdentifierField,
  mappedIdentifiers,
  setColumnField,
} from "./contactImport";

describe("setColumnField", () => {
  it("maps a column and unmaps it", () => {
    const mapped = setColumnField({}, "Nome", "name");
    expect(mapped).toEqual({ Nome: "name" });
    expect(setColumnField(mapped, "Nome", "")).toEqual({});
  });

  it("moves a field taken by another column", () => {
    expect(
      setColumnField({ Email: "email", Nome: "name" }, "Contato", "email"),
    ).toEqual({ Nome: "name", Contato: "email" });
  });
});

describe("identifiers and ignored columns", () => {
  it("knows e-mail and phone as identifiers", () => {
    expect(isIdentifierField("email")).toBe(true);
    expect(isIdentifierField("phone")).toBe(true);
    expect(isIdentifierField("name")).toBe(false);
    expect(mappedIdentifiers({ Fone: "phone", Mail: "email" })).toEqual([
      "email",
      "phone",
    ]);
    expect(mappedIdentifiers({ Nome: "name" })).toEqual([]);
  });

  it("lists the columns not imported", () => {
    expect(ignoredColumns(["Nome", "Cidade"], { Nome: "name" })).toEqual([
      "Cidade",
    ]);
  });
});

describe("contactImportTemplate", () => {
  it("names a column per field and quotes a cell with a comma", () => {
    const csv = contactImportTemplate((field) => field.toUpperCase());
    expect(csv).toBe(
      'NAME,EMAIL,PHONE,TAGS\nMaria Silva,maria@exemplo.com,+5511999999999,"cliente, vip"\n',
    );
  });
});
