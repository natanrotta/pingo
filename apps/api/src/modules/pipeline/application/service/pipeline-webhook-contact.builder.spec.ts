import type { PipelineWebhookFieldMapDTO } from "@pingo/shared-types";
import {
  ignoredWebhookKeys,
  isJsonObject,
  readWebhookContact,
} from "./pipeline-webhook-contact.builder";

const fields: PipelineWebhookFieldMapDTO[] = [
  { key: "lead.nome", field: "name" },
  { key: "lead.telefone", field: "phone" },
  { key: "E-mail", field: "email" },
];

describe("readWebhookContact", () => {
  it("reads dotted paths, trims, lower-cases the e-mail and puts the phone in E.164", () => {
    expect(
      readWebhookContact(fields, {
        lead: { nome: "  Ana Souza ", telefone: "(48) 99102-3381" },
        "E-mail": " Ana@Exemplo.COM ",
      }),
    ).toEqual({
      name: "Ana Souza",
      email: "ana@exemplo.com",
      phone: expect.objectContaining({ e164: "+5548991023381" }),
    });
  });

  it("reads a flat key that holds dots before the path", () => {
    expect(
      readWebhookContact(fields, {
        "lead.telefone": "+55 48 99102-3381",
        lead: { telefone: "nothing" },
      }).phone?.e164,
    ).toBe("+5548991023381");
  });

  it("turns a number into its digits", () => {
    expect(
      readWebhookContact([{ key: "fone", field: "phone" }], {
        fone: 5548991023381,
      }).phone?.e164,
    ).toBe("+5548991023381");
  });

  it("counts as nothing what is missing, blank, unreadable or not text", () => {
    expect(
      readWebhookContact(fields, {
        lead: { nome: "   ", telefone: "12" },
        "E-mail": "not-an-email",
      }),
    ).toEqual({ name: null, email: null, phone: null });
    expect(
      readWebhookContact(fields, {
        lead: { nome: { first: "Ana" }, telefone: true },
        "E-mail": null,
      }),
    ).toEqual({ name: null, email: null, phone: null });
    expect(readWebhookContact(fields, { lead: "text" })).toEqual({
      name: null,
      email: null,
      phone: null,
    });
  });

  it("cuts a long name to a contact's", () => {
    expect(
      readWebhookContact(fields, { lead: { nome: "x".repeat(300) } }).name,
    ).toHaveLength(120);
  });

  it("never reads up the prototype", () => {
    expect(
      readWebhookContact([{ key: "constructor.name", field: "name" }], {}).name,
    ).toBeNull();
  });
});

describe("ignoredWebhookKeys", () => {
  it("lists the top-level keys no line reads", () => {
    expect(
      ignoredWebhookKeys(fields, {
        lead: {},
        "E-mail": "a@b.co",
        utm_source: "google",
        page: "/",
      }),
    ).toEqual(["utm_source", "page"]);
  });
});

describe("isJsonObject", () => {
  it("is an object, not an array nor null", () => {
    expect(isJsonObject({})).toBe(true);
    expect(isJsonObject([])).toBe(false);
    expect(isJsonObject(null)).toBe(false);
    expect(isJsonObject("x")).toBe(false);
  });
});
