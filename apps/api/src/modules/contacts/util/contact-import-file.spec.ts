import {
  guessContactImportMapping,
  readContactImportFile,
  toImportRow,
} from "./contact-import-file";

const bytes = (text: string) => new TextEncoder().encode(text);

describe("readContactImportFile", () => {
  it("reads the header and one cell per column on every line", () => {
    expect(
      readContactImportFile(bytes("Nome;E-mail\nAna ; ana@x.com\nBia\n")),
    ).toEqual({
      headers: ["Nome", "E-mail"],
      rows: [
        ["Ana", "ana@x.com"],
        ["Bia", ""],
      ],
    });
  });

  it("names blank columns and tells repeated ones apart", () => {
    expect(readContactImportFile(bytes("email,,Email\n")).headers).toEqual([
      "email",
      "Coluna 2",
      "Email (2)",
    ]);
  });

  it("is empty for an empty file", () => {
    expect(readContactImportFile(bytes(""))).toEqual({ headers: [], rows: [] });
  });
});

describe("guessContactImportMapping", () => {
  it("guesses by name, without accents nor case", () => {
    expect(
      guessContactImportMapping([
        "Nome completo",
        "E-MAIL",
        "Telefone",
        "Etiquetas",
        "Cidade",
      ]),
    ).toEqual({
      "Nome completo": "name",
      "E-MAIL": "email",
      Telefone: "phone",
      Etiquetas: "tags",
    });
  });

  it("guesses a field for one column only", () => {
    expect(guessContactImportMapping(["celular", "whatsapp"])).toEqual({
      celular: "phone",
    });
  });
});

describe("toImportRow", () => {
  it("fills the mapped fields and splits the tags", () => {
    expect(
      toImportRow(
        ["Nome", "Mail", "Tags", "Cidade"],
        ["Ana", "ana@x.com", "vip, sp;lead", "Floripa"],
        { Nome: "name", Mail: "email", Tags: "tags" },
      ),
    ).toEqual({ name: "Ana", email: "ana@x.com", tags: ["vip", "sp", "lead"] });
  });

  it("leaves out blank cells", () => {
    expect(
      toImportRow(["Nome", "Fone"], ["", "48 99102-3381"], {
        Nome: "name",
        Fone: "phone",
      }),
    ).toEqual({ phone: "48 99102-3381" });
  });
});
