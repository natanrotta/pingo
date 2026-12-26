import { describe, expect, it } from "vitest";
import {
  EMAIL_VARIABLES,
  emailTemplateRefusal,
  renderEmailHtml,
} from "@pingo/shared-types";
import { variableToken } from "./emailVariables";

describe("variableToken", () => {
  it("writes what the API accepts, in the text and in an attribute", () => {
    const tokens = EMAIL_VARIABLES.map((variable) =>
      variableToken(variable, "cliente"),
    );
    expect(tokens).toEqual([
      "{{contato.nome | 'cliente'}}",
      "{{contato.primeiro_nome | 'cliente'}}",
      "{{contato.email}}",
      "{{contato.telefone}}",
    ]);
    const nobody = { name: null, email: "a@x.com", phone: null };
    for (const token of tokens) {
      expect(emailTemplateRefusal({ html: token })).toBeNull();
    }
    expect(
      renderEmailHtml(`<a title="${tokens[1]}">${tokens[0]}</a>`, nobody),
    ).toBe('<a title="cliente">cliente</a>');
  });
});
