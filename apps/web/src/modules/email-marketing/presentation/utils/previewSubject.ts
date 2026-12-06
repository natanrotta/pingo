import { renderEmailTemplate, type EmailRecipientSample } from "@pingo/shared-types";

/** The subject as the sample contact gets it (`{{primeiro_nome}}` filled),
 *  by the same function the API sends with. */
export function previewSubject(
  subject: string,
  recipient: EmailRecipientSample,
): string {
  return renderEmailTemplate(
    { subject, preheader: null, ctaUrl: "", html: "" },
    recipient,
    "preview",
  ).subject;
}
