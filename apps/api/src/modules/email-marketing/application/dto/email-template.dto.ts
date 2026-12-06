import { z } from "zod";
import { EMAIL_TEMPLATE_LIMITS } from "@pingo/shared-types";

/** The subject is a header sent as it is: one line, no control character
 *  and no mark that reorders text (bidi). */
const plainLine =
  // eslint-disable-next-line no-control-regex -- refusing them is the point
  /^[^\u0000-\u001f\u007f-\u009f\u200e\u200f\u202a-\u202e\u2066-\u2069]*$/;

const htmlField = z
  .string()
  .min(1)
  .refine(
    (value) =>
      Buffer.byteLength(value, "utf8") <= EMAIL_TEMPLATE_LIMITS.htmlBytes,
    { message: "The HTML is larger than 512 KB" },
  );

const fields = {
  name: z.string().trim().min(1).max(EMAIL_TEMPLATE_LIMITS.name),
  subject: z
    .string()
    .trim()
    .min(1)
    .max(EMAIL_TEMPLATE_LIMITS.subject)
    .regex(plainLine),
  html: htmlField,
};

export const CreateEmailTemplateDTOSchema = z.object(fields).strict();

export type CreateEmailTemplateDTO = z.infer<
  typeof CreateEmailTemplateDTOSchema
>;

export const UpdateEmailTemplateDTOSchema = z
  .object({
    name: fields.name.optional(),
    subject: fields.subject.optional(),
    html: fields.html.optional(),
  })
  .strict()
  .refine((body) => Object.values(body).some((value) => value !== undefined), {
    message: "Nothing to change",
  });

export type UpdateEmailTemplateDTO = z.infer<
  typeof UpdateEmailTemplateDTOSchema
>;
