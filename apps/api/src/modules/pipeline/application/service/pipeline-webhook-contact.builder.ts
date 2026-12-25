import type {
  PipelineWebhookField,
  PipelineWebhookFieldMapDTO,
} from "@pingo/shared-types";
import {
  emailField,
  MAX_CONTACT_NAME,
} from "@modules/contacts/application/dto/contact.dto";
import {
  type Phone,
  parsePhone,
} from "@modules/contacts/domain/value-object/phone";

/** The contact a submission describes; a field it did not give (or gave
 *  unreadable) is null. */
export interface WebhookContact {
  name: string | null;
  email: string | null;
  phone: Phone | null;
}

export const isJsonObject = (
  value: unknown,
): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

/** A key as it is (a flat key may hold dots), else as a dotted path into
 *  nested objects (`lead.telefone`). */
export function webhookValueAt(
  payload: Record<string, unknown>,
  key: string,
): unknown {
  if (Object.hasOwn(payload, key)) return payload[key];
  let current: unknown = payload;
  for (const part of key.split(".")) {
    if (!isJsonObject(current) || !Object.hasOwn(current, part)) {
      return undefined;
    }
    current = current[part];
  }
  return current;
}

/** A string trimmed, or a finite number as its digits; anything else (and
 *  a blank) is nothing. */
function textAt(payload: Record<string, unknown>, key: string): string | null {
  const value = webhookValueAt(payload, key);
  const text =
    typeof value === "string"
      ? value.trim()
      : typeof value === "number" && Number.isFinite(value)
        ? String(value)
        : "";
  return text || null;
}

/** The contact the mapped keys of `payload` give: the e-mail read like the
 *  dashboard's (lower case, valid), the phone in E.164 (a number with no
 *  `+` is Brazil's), the name cut to a contact's. */
export function readWebhookContact(
  fields: PipelineWebhookFieldMapDTO[],
  payload: Record<string, unknown>,
): WebhookContact {
  const text = (field: PipelineWebhookField): string | null => {
    const line = fields.find(
      (candidate) => "field" in candidate && candidate.field === field,
    );
    return line ? textAt(payload, line.key) : null;
  };
  const rawEmail = text("email");
  const email = rawEmail ? emailField.safeParse(rawEmail) : null;
  const rawPhone = text("phone");
  return {
    name: text("name")?.slice(0, MAX_CONTACT_NAME) ?? null,
    email: email?.success ? email.data : null,
    phone: rawPhone ? parsePhone(rawPhone) : null,
  };
}

/** The top-level keys of `payload` that no line of the mapping reads. */
export function ignoredWebhookKeys(
  fields: PipelineWebhookFieldMapDTO[],
  payload: Record<string, unknown>,
): string[] {
  const read = new Set(
    fields.flatMap(({ key }) => [key, key.split(".")[0] ?? key]),
  );
  return Object.keys(payload).filter((key) => !read.has(key));
}
