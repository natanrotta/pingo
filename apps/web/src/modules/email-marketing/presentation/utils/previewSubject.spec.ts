import { describe, expect, it } from "vitest";
import { previewSubject } from "./previewSubject";

describe("previewSubject", () => {
  it("fills the variables with the sample contact", () => {
    expect(
      previewSubject("{{primeiro_nome}}, sua vaga · {{email}}", {
        name: "Ana Souza",
        email: "ana@x.com",
      }),
    ).toBe("Ana, sua vaga · ana@x.com");
  });

  it("keeps a subject without variables as it is", () => {
    expect(previewSubject("Oferta", { name: "Ana", email: "a@x.com" })).toBe(
      "Oferta",
    );
  });
});
