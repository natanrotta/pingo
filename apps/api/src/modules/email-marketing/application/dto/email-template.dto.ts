import { z } from "zod";
import { EMAIL_TEMPLATE_LIMITS } from "@pingo/shared-types";

const oneLine = /^[^\r\n]*$/;

const ctaUrlField = z
  .string()
  .trim()
  .max(EMAIL_TEMPLATE_LIMITS.ctaUrl)
  .url()
  .refine((value) => /^https?:\/\//i.test(value), {
    message: "The button's link must use http or https",
  });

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
    .regex(oneLine),
  // Blank is no preheader.
  preheader: z
    .string()
    .trim()
    .max(EMAIL_TEMPLATE_LIMITS.preheader)
    .regex(oneLine)
    .nullable()
    .optional()
    .transform((value) =>
      value ? value : value === undefined ? undefined : null,
    ),
  ctaUrl: ctaUrlField,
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
    preheader: fields.preheader,
    ctaUrl: fields.ctaUrl.optional(),
    html: fields.html.optional(),
  })
  .strict()
  .refine((body) => Object.values(body).some((value) => value !== undefined), {
    message: "Nothing to change",
  });

export type UpdateEmailTemplateDTO = z.infer<
  typeof UpdateEmailTemplateDTOSchema
>;
