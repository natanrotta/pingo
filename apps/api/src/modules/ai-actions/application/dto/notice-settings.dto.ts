import { z } from "zod";
import {
  AI_NOTICE_BODY_MAX,
  AI_NOTICE_CODE_LENGTH,
  AI_NOTICE_TYPES,
  AI_NOTICE_WORD_MAX,
} from "@pingo/shared-types";

const body = z.string().trim().min(1).max(AI_NOTICE_BODY_MAX);
// Upper case, as the message shows it; an answer is compared without case.
const word = z
  .string()
  .trim()
  .min(1)
  .max(AI_NOTICE_WORD_MAX)
  .transform((value) => value.toUpperCase());

/** `PATCH /ai/notifications` body. `null` goes back to the default. What the
 *  message and the words must hold is the use case's to check: it needs both
 *  the new and the stored values. */
export const UpdateNoticeSettingsDTOSchema = z
  .object({
    approvalsOn: z.boolean().optional(),
    handoffsOn: z.boolean().optional(),
    body: body.nullable().optional(),
    yesWord: word.nullable().optional(),
    noWord: word.nullable().optional(),
  })
  .strict();

export type UpdateNoticeSettingsDTO = z.infer<
  typeof UpdateNoticeSettingsDTOSchema
>;

/**
 * `POST /ai/notifications/phone/code` body: the user's number, as digits with
 * the country code. A Brazilian number typed without it (10 or 11 digits) gets
 * 55; WhatsApp then says how the number is really addressed.
 */
export const SendNoticeCodeDTOSchema = z
  .object({
    phone: z
      .string()
      .trim()
      .max(32)
      .transform((value) => value.replace(/\D/g, ""))
      .pipe(z.string().min(10).max(15))
      .transform((digits) => (digits.length <= 11 ? `55${digits}` : digits)),
  })
  .strict();

export type SendNoticeCodeDTO = z.infer<typeof SendNoticeCodeDTOSchema>;

/** `POST /ai/notifications/phone/confirm` body. */
export const ConfirmNoticeCodeDTOSchema = z
  .object({
    code: z
      .string()
      .trim()
      .regex(new RegExp(`^\\d{${AI_NOTICE_CODE_LENGTH}}$`)),
  })
  .strict();

export type ConfirmNoticeCodeDTO = z.infer<typeof ConfirmNoticeCodeDTOSchema>;

/** `POST /ai/notifications/preview` body: what is on the form, saved or not. */
export const PreviewNoticeDTOSchema = z
  .object({
    type: z.enum(AI_NOTICE_TYPES),
    body: body.optional(),
    yesWord: word.optional(),
    noWord: word.optional(),
  })
  .strict();

export type PreviewNoticeDTO = z.infer<typeof PreviewNoticeDTOSchema>;
