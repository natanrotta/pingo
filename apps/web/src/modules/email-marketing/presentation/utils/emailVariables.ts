import type { EmailVariable } from "@pingo/shared-types";

const KEYS = {
  "contato.nome": "name",
  "contato.primeiro_nome": "firstName",
  "contato.email": "email",
  "contato.telefone": "phone",
} as const satisfies Record<EmailVariable, string>;

/** The end of its i18n key in `variables.names`. */
export const variableKey = (variable: EmailVariable) => KEYS[variable];

const NAMES: readonly EmailVariable[] = [
  "contato.nome",
  "contato.primeiro_nome",
];

/** What the menu writes. Single quotes: it may land inside an attribute. */
export const variableToken = (
  variable: EmailVariable,
  fallback: string,
): string =>
  NAMES.includes(variable)
    ? `{{${variable} | '${fallback}'}}`
    : `{{${variable}}}`;
