import { z } from "zod";

const emailField = z.string().trim().email().max(254);

// Goes into the `From` header as `Name <e-mail>`.
const fromNameField = z
  .string()
  .trim()
  .min(1)
  .max(120)
  .regex(/^[^<>"\r\n]+$/);

export const SaveEmailConnectionDTOSchema = z
  .object({
    apiKey: z
      .string()
      .trim()
      .max(200)
      .regex(/^ms_\S+$/),
    fromName: fromNameField,
    fromEmail: emailField,
    replyTo: emailField.nullable().optional(),
  })
  .strict();

export type SaveEmailConnectionDTO = z.infer<
  typeof SaveEmailConnectionDTOSchema
>;

export const UpdateEmailSenderDTOSchema = z
  .object({
    fromName: fromNameField.optional(),
    fromEmail: emailField.optional(),
    replyTo: emailField.nullable().optional(),
    /** At least 1 here; at most the plan's quota, which the use case knows
     *  (422 `EMAIL_DAILY_LIMIT_ABOVE_PLAN`). */
    dailyLimit: z.number().int().min(1).optional(),
  })
  .strict()
  .refine(
    (body) =>
      body.fromName !== undefined ||
      body.fromEmail !== undefined ||
      body.replyTo !== undefined ||
      body.dailyLimit !== undefined,
    { message: "Nothing to change" },
  );

export type UpdateEmailSenderDTO = z.infer<typeof UpdateEmailSenderDTOSchema>;
