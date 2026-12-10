// The WhatsApp notices of Ações da IA (Configurações › Aprovações): the
// notifier number, the user's verified number and the message Pingo writes.
import type { DeviceStatus } from "./devices.js";

/** The three messages, all written by Pingo from the same variables. */
export const AI_NOTICE_TYPES = ["approval", "handoff", "failure"] as const;

export type AiNoticeType = (typeof AI_NOTICE_TYPES)[number];

/** What a message may hold between braces. Only `motivo` is the agent's. */
export const AI_NOTICE_VARIABLES = [
  "agente",
  "contexto",
  "motivo",
  "resultado",
  "sim",
  "nao",
  "link",
] as const;

export type AiNoticeVariable = (typeof AI_NOTICE_VARIABLES)[number];

/** Without these in the approval message, the person cannot tell what is asked
 *  nor what to answer. */
export const AI_NOTICE_REQUIRED_VARIABLES = [
  "contexto",
  "sim",
  "nao",
] as const satisfies readonly AiNoticeVariable[];

export const AI_NOTICE_BODY_MAX = 1500;
export const AI_NOTICE_WORD_MAX = 12;
/** How much of the agent's reason goes in a message. */
export const AI_NOTICE_REASON_MAX = 300;
export const AI_NOTICE_CODE_LENGTH = 6;

/** Why an approval message cannot be saved. */
export const AI_NOTICE_BODY_ISSUES = [
  "missing_variable",
  "unknown_variable",
  "reason_before_context",
] as const;

export type AiNoticeBodyIssue = (typeof AI_NOTICE_BODY_ISSUES)[number];

/** The WhatsApp that sends the notices. It is no device of the account. */
export interface AiNotifierDTO {
  status: DeviceStatus;
  /** Its number (digits); null until it is paired. */
  number: string | null;
  connectedAt: string | null;
}

/** `GET /ai/notifications` 200, and what every change of it answers. */
export interface AiNoticeSettingsDTO {
  notifier: AiNotifierDTO | null;
  /** The user's verified number (digits, with the country code). */
  phone: string | null;
  phoneVerifiedAt: string | null;
  /** A number whose code was sent and can still be confirmed. */
  pendingPhone: string | null;
  codeExpiresAt: string | null;
  approvalsOn: boolean;
  handoffsOn: boolean;
  /** The approval message in use: the account's, or the default. */
  body: string;
  defaultBody: string;
  bodyIsDefault: boolean;
  yesWord: string;
  noWord: string;
  defaultYesWord: string;
  defaultNoWord: string;
}

/** `PATCH /ai/notifications` body. `null` restores the default. */
export interface UpdateAiNoticeSettingsRequestDTO {
  approvalsOn?: boolean;
  handoffsOn?: boolean;
  body?: string | null;
  yesWord?: string | null;
  noWord?: string | null;
}

/** `POST /ai/notifications/phone/code` body. */
export interface SendAiNoticeCodeRequestDTO {
  phone: string;
}

/** `POST /ai/notifications/phone/confirm` body. */
export interface ConfirmAiNoticeCodeRequestDTO {
  code: string;
}

/** `POST /ai/notifications/preview` body: what is on the form, saved or not. */
export interface AiNoticePreviewRequestDTO {
  type: AiNoticeType;
  body?: string;
  yesWord?: string;
  noWord?: string;
}

/** The message as it would arrive, with an example request. */
export interface AiNoticePreviewDTO {
  text: string;
}
