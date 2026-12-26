/**
 * Every error code the API can put on the wire (`error.code` in the response
 * envelope). One entry per code the API actually throws or responds with.
 * The API's `error-codes.spec.ts` pins the locale parity, so adding a code
 * means adding its message to `apps/api/src/shared/i18n/locales/{pt-BR,en,es}/
 * errors.json`. The web client branches on these values, never on `message`.
 */
export const ErrorCodes = {
  // Fallback — used when an unknown/uncategorized error bubbles up.
  // Keeps the client response shape stable and gives the error reporter a
  // consistent grouping key.
  GENERIC_ERROR: "GENERIC_ERROR",

  // User
  USER_NOT_FOUND: "USER_NOT_FOUND",
  /** Sign-in / refresh on a user whose status is not ACTIVE. */
  ACCOUNT_BLOCKED: "ACCOUNT_BLOCKED",

  // Auth
  AUTH_INVALID_CREDENTIALS: "AUTH_INVALID_CREDENTIALS",
  AUTH_TOKEN_EXPIRED: "AUTH_TOKEN_EXPIRED",
  AUTH_TOKEN_INVALID: "AUTH_TOKEN_INVALID",
  AUTH_TOKEN_REVOKED: "AUTH_TOKEN_REVOKED",
  AUTH_NO_TOKEN: "AUTH_NO_TOKEN",
  AUTH_EMAIL_ALREADY_EXISTS: "AUTH_EMAIL_ALREADY_EXISTS",
  AUTH_GOOGLE_ONLY: "AUTH_GOOGLE_ONLY",
  AUTH_GOOGLE_TOKEN_INVALID: "AUTH_GOOGLE_TOKEN_INVALID",
  AUTH_PASSWORD_RESET_TOKEN_INVALID: "AUTH_PASSWORD_RESET_TOKEN_INVALID",
  AUTH_PASSWORD_RESET_TOKEN_EXPIRED: "AUTH_PASSWORD_RESET_TOKEN_EXPIRED",
  AUTH_PASSWORD_RESET_TOKEN_USED: "AUTH_PASSWORD_RESET_TOKEN_USED",
  /** Wrong e-mail-confirmation PIN. Intentionally vague to avoid leaking how
   *  many digits matched. */
  AUTH_EMAIL_VERIFICATION_PIN_INVALID: "AUTH_EMAIL_VERIFICATION_PIN_INVALID",
  /** PIN expired, never issued, or already consumed — the user must request
   *  a new code. */
  AUTH_EMAIL_VERIFICATION_PIN_EXPIRED: "AUTH_EMAIL_VERIFICATION_PIN_EXPIRED",
  /** Too many wrong attempts (lockout) or a resend requested inside the
   *  cooldown window. */
  AUTH_EMAIL_VERIFICATION_RATE_LIMITED: "AUTH_EMAIL_VERIFICATION_RATE_LIMITED",
  /** The e-mail was already confirmed — the FE should move on. */
  AUTH_EMAIL_ALREADY_VERIFIED: "AUTH_EMAIL_ALREADY_VERIFIED",

  // Phone
  /** Phone parts (country_code + national_number) didn't yield a valid E.164.
   *  Surfaced when the user types a number that fails region validation. */
  INVALID_PHONE: "INVALID_PHONE",

  // File
  FILE_REQUIRED: "FILE_REQUIRED",
  FILE_INVALID_TYPE: "FILE_INVALID_TYPE",
  /** Larger than the endpoint takes. */
  FILE_TOO_LARGE: "FILE_TOO_LARGE",
  FILE_UPLOAD_FAILED: "FILE_UPLOAD_FAILED",
  FILE_DOWNLOAD_FAILED: "FILE_DOWNLOAD_FAILED",

  // Mail
  MAIL_SEND_FAILED: "MAIL_SEND_FAILED",

  // Rate limiting (one code per shield so the FE can tell them apart)
  AUTH_RATE_LIMIT: "AUTH_RATE_LIMIT",
  /** Anonymous /api/public/* surface — coarse IP-keyed HTTP shield. The
   *  use-case layer still owns the per-resource brute-force guard. */
  PUBLIC_RATE_LIMIT: "PUBLIC_RATE_LIMIT",

  // WhatsApp Gateway — devices
  DEVICE_NOT_FOUND: "DEVICE_NOT_FOUND",
  /** Registration with a name another device of the account already owns. */
  DEVICE_NAME_TAKEN: "DEVICE_NAME_TAKEN",
  /** `POST /devices/:id/connect` on a device whose socket is already live. */
  DEVICE_ALREADY_CONNECTED: "DEVICE_ALREADY_CONNECTED",
  /** An operation that needs a live session (groups, media, read receipts) on
   *  an offline device. */
  DEVICE_OFFLINE: "DEVICE_OFFLINE",
  /** Connecting while WhatsApp's temporary ban lasts. */
  DEVICE_TEMP_BANNED: "DEVICE_TEMP_BANNED",
  /** A pairing code for a device that still has its pairing. */
  DEVICE_ALREADY_PAIRED: "DEVICE_ALREADY_PAIRED",
  /** WhatsApp did not start the pairing in time: try again. */
  PAIRING_UNAVAILABLE: "PAIRING_UNAVAILABLE",
  /** An operation of one type of device, on a device of the other type. */
  DEVICE_TYPE_MISMATCH: "DEVICE_TYPE_MISMATCH",
  /** The service that owns the sessions did not answer. */
  CONNECTOR_UNAVAILABLE: "CONNECTOR_UNAVAILABLE",
  /** WhatsApp refused or failed the operation. */
  WHATSAPP_REQUEST_FAILED: "WHATSAPP_REQUEST_FAILED",
  /** An import of the history needs a connected WhatsApp Web device. */
  HISTORY_SYNC_UNAVAILABLE: "HISTORY_SYNC_UNAVAILABLE",
  /** No import with this id in the account. */
  HISTORY_SYNC_NOT_FOUND: "HISTORY_SYNC_NOT_FOUND",

  // WhatsApp Official (Meta)
  /** This Pingo has no Meta app configured. */
  OFFICIAL_DISABLED: "OFFICIAL_DISABLED",
  /** Meta does not accept the token, or it belongs to another app. */
  OFFICIAL_TOKEN_INVALID: "OFFICIAL_TOKEN_INVALID",
  /** The token cannot manage and send for this WhatsApp Business Account. */
  OFFICIAL_TOKEN_NO_ACCESS: "OFFICIAL_TOKEN_NO_ACCESS",
  /** The number does not belong to the WhatsApp Business Account. */
  OFFICIAL_PHONE_NOT_FOUND: "OFFICIAL_PHONE_NOT_FOUND",
  /** The number, or its business account, is already in use. */
  OFFICIAL_ALREADY_REGISTERED: "OFFICIAL_ALREADY_REGISTERED",
  /** Meta did not answer, or failed. */
  META_UNAVAILABLE: "META_UNAVAILABLE",
  /** The login with Facebook kept for the signup expired: log in again. */
  SIGNUP_SESSION_EXPIRED: "SIGNUP_SESSION_EXPIRED",
  /** The login with Facebook did not give the channel's permissions: its
   *  configuration at Meta does not ask for them, or a later login replaced
   *  them. */
  SIGNUP_PERMISSIONS_MISSING: "SIGNUP_PERMISSIONS_MISSING",
  /** This Pingo has no Instagram: `INSTAGRAM_ENABLED` is off. */
  INSTAGRAM_DISABLED: "INSTAGRAM_DISABLED",
  /** Meta does not accept the token, or it does not reach this account. */
  INSTAGRAM_TOKEN_INVALID: "INSTAGRAM_TOKEN_INVALID",
  /** The login may not subscribe the account's Page (`pages_manage_metadata`,
   *  `pages_messaging`), so Meta would never call about it. */
  INSTAGRAM_PAGE_PERMISSION_MISSING: "INSTAGRAM_PAGE_PERMISSION_MISSING",
  /** The login reaches no Facebook Page linked to the account: without a
   *  Page to subscribe, Meta would never call about it. */
  INSTAGRAM_PAGE_NOT_FOUND: "INSTAGRAM_PAGE_NOT_FOUND",
  /** The account is already a device, of this or of another account. */
  INSTAGRAM_ALREADY_REGISTERED: "INSTAGRAM_ALREADY_REGISTERED",
  /** Only one private answer per comment, within 7 days, and not after a live. */
  INSTAGRAM_REPLY_UNAVAILABLE: "INSTAGRAM_REPLY_UNAVAILABLE",
  /** The chat only has comments and mentions: the person never wrote in a
   *  direct message, so nothing can be sent there. */
  INSTAGRAM_PUBLIC_ONLY_CHAT: "INSTAGRAM_PUBLIC_ONLY_CHAT",
  /** Meta refused the operation. */
  META_REQUEST_FAILED: "META_REQUEST_FAILED",
  /** This type of device cannot send this kind of message, or do this. */
  CHANNEL_NOT_SUPPORTED: "CHANNEL_NOT_SUPPORTED",
  /** Only one of our own messages, recent enough and still there, is deleted
   *  for everyone. */
  MESSAGE_NOT_DELETABLE: "MESSAGE_NOT_DELETABLE",
  /** Only a message that failed, and that still has what it sent, is sent
   *  again (`POST …/messages/:id/resend`). */
  MESSAGE_NOT_RESENDABLE: "MESSAGE_NOT_RESENDABLE",
  /** An official number reacts only to a message the person sent in the last
   *  30 days, still there. */
  MESSAGE_NOT_REACTABLE: "MESSAGE_NOT_REACTABLE",
  /** Outside of the 24 h window, only a template can be sent. */
  WINDOW_CLOSED: "WINDOW_CLOSED",
  TEMPLATE_NOT_FOUND: "TEMPLATE_NOT_FOUND",
  /** It is not approved, or it has a part that Pingo cannot send. */
  TEMPLATE_NOT_SENDABLE: "TEMPLATE_NOT_SENDABLE",
  /** A variable or the file of the header is missing, or is one too many. */
  TEMPLATE_VARIABLES_INVALID: "TEMPLATE_VARIABLES_INVALID",

  // WhatsApp Gateway — messaging
  MESSAGE_NOT_FOUND: "MESSAGE_NOT_FOUND",
  /** Same `Idempotency-Key` + a DIFFERENT payload. (Same key + same payload
   *  replays the original 202 and is NOT an error.) */
  IDEMPOTENCY_KEY_CONFLICT: "IDEMPOTENCY_KEY_CONFLICT",
  /** The target number is not a WhatsApp account. */
  NUMBER_NOT_ON_WHATSAPP: "NUMBER_NOT_ON_WHATSAPP",
  /** The daily limit of people who never wrote to this number. */
  FIRST_CONTACT_LIMIT: "FIRST_CONTACT_LIMIT",
  /** WhatsApp restricted first contacts from this number for now. */
  OUTREACH_PAUSED: "OUTREACH_PAUSED",

  // Conversations
  CHAT_NOT_FOUND: "CHAT_NOT_FOUND",
  SCHEDULED_MESSAGE_NOT_FOUND: "SCHEDULED_MESSAGE_NOT_FOUND",
  /** 422: less than 5 minutes or more than 90 days ahead (`details.reason`). */
  SCHEDULED_MESSAGE_TIME_INVALID: "SCHEDULED_MESSAGE_TIME_INVALID",
  /** 409: the chat has its most scheduled messages (`details.max`). */
  SCHEDULED_MESSAGE_LIMIT_REACHED: "SCHEDULED_MESSAGE_LIMIT_REACHED",
  /** 409: it was sent or canceled, or it is being sent right now. */
  SCHEDULED_MESSAGE_NOT_EDITABLE: "SCHEDULED_MESSAGE_NOT_EDITABLE",
  /** Never thrown: why a scheduled message is FAILED when what refused it
   *  has no code of its own. */
  SCHEDULED_MESSAGE_SEND_FAILED: "SCHEDULED_MESSAGE_SEND_FAILED",
  /** Never thrown: at its time, a module it needs was off. */
  SCHEDULED_MESSAGE_MODULE_OFF: "SCHEDULED_MESSAGE_MODULE_OFF",
  /** The person answered while its approval waited. */
  SCHEDULED_MESSAGE_REPLIED: "SCHEDULED_MESSAGE_REPLIED",
  /** The message has no media, or WhatsApp no longer has it. */
  MEDIA_UNAVAILABLE: "MEDIA_UNAVAILABLE",
  MEDIA_NOT_FOUND: "MEDIA_NOT_FOUND",
  MEDIA_TOO_LARGE: "MEDIA_TOO_LARGE",
  /** The file of `POST /media` stopped arriving, or arrived too slowly. */
  UPLOAD_TOO_SLOW: "UPLOAD_TOO_SLOW",
  /** The account sent as many files to `POST /media` as a day allows. */
  UPLOAD_QUOTA_EXCEEDED: "UPLOAD_QUOTA_EXCEEDED",
  /** The chat has a newer message than the one the caller read. */
  CHAT_CHANGED: "CHAT_CHANGED",

  /** A session operation while the API runs with `WHATSAPP_ENABLED=false`. */
  WA_GATEWAY_DISABLED: "WA_GATEWAY_DISABLED",

  // WhatsApp Gateway — webhooks
  /** An outbound fetch (webhook delivery) targeted a non-public address —
   *  SEC-C6 guard. */
  OUTBOUND_URL_BLOCKED: "OUTBOUND_URL_BLOCKED",
  WEBHOOK_DELIVERY_NOT_FOUND: "WEBHOOK_DELIVERY_NOT_FOUND",
  /** A webhook URL, or its test, for a hook this type of device never calls
   *  (`DEVICE_TYPE_WEBHOOKS`). */
  WEBHOOK_NOT_AVAILABLE: "WEBHOOK_NOT_AVAILABLE",
  /** A webhook test for a hook with no saved URL. */
  WEBHOOK_URL_MISSING: "WEBHOOK_URL_MISSING",
  ACCOUNT_WEBHOOK_NOT_FOUND: "ACCOUNT_WEBHOOK_NOT_FOUND",
  /** The account has `MAX_ACCOUNT_WEBHOOKS` already. */
  ACCOUNT_WEBHOOK_LIMIT: "ACCOUNT_WEBHOOK_LIMIT",

  // WhatsApp Gateway — API tokens (Authorization: Bearer pgo_…)
  /** No `Authorization: Bearer` API token on `/api/v1` or `/api/mcp`. */
  API_TOKEN_MISSING: "API_TOKEN_MISSING",
  /** The presented API token is unknown OR revoked — the two are intentionally
   *  indistinguishable to the caller. */
  API_TOKEN_INVALID: "API_TOKEN_INVALID",
  /** Revoking a token that does not exist or was already revoked. */
  API_TOKEN_NOT_FOUND: "API_TOKEN_NOT_FOUND",

  // Agents (Ações da IA)
  AGENT_NOT_FOUND: "AGENT_NOT_FOUND",
  /** Another agent of the account already has this id. */
  AGENT_KEY_TAKEN: "AGENT_KEY_TAKEN",
  /** The agent id of the MCP URL is not a valid one. */
  AGENT_KEY_INVALID: "AGENT_KEY_INVALID",
  /** The agent is turned off: nothing it asks for is done. */
  AGENT_INACTIVE: "AGENT_INACTIVE",
  /** The token may not connect as this agent. */
  AGENT_NOT_ALLOWED: "AGENT_NOT_ALLOWED",
  AGENT_LIMIT_REACHED: "AGENT_LIMIT_REACHED",
  /** A write came through the MCP URL that names no agent. */
  AGENT_REQUIRED: "AGENT_REQUIRED",
  /** An action that always needs an approval was set to direct. */
  AGENT_POLICY_DIRECT_NOT_ALLOWED: "AGENT_POLICY_DIRECT_NOT_ALLOWED",
  /** The chat or the deal is with the user or with another agent. */
  AGENT_NOT_ASSIGNEE: "AGENT_NOT_ASSIGNEE",
  /** No such work in the queue of the agent. */
  AGENT_WORK_NOT_FOUND: "AGENT_WORK_NOT_FOUND",
  /** The agent is off, or its queue is paused: it takes no work. */
  AGENT_QUEUE_PAUSED: "AGENT_QUEUE_PAUSED",
  /** The agent finishes only what it was given. */
  AGENT_WORK_NOT_GIVEN: "AGENT_WORK_NOT_GIVEN",
  /** The agent's policy does not allow the action. */
  AGENT_ACTION_BLOCKED: "AGENT_ACTION_BLOCKED",
  /** No such action in the account. */
  AI_ACTION_NOT_FOUND: "AI_ACTION_NOT_FOUND",
  /** The action was already decided. */
  AI_ACTION_NOT_PENDING: "AI_ACTION_NOT_PENDING",
  AI_ACTION_EXPIRED: "AI_ACTION_EXPIRED",
  /** The WhatsApp of notices is not connected: nothing can be sent from it. */
  AI_NOTIFIER_NOT_CONNECTED: "AI_NOTIFIER_NOT_CONNECTED",
  /** The number typed is the notifier's own. */
  AI_NOTICE_PHONE_IS_NOTIFIER: "AI_NOTICE_PHONE_IS_NOTIFIER",
  /** The code is wrong, expired, or none was asked for. */
  AI_NOTICE_CODE_INVALID: "AI_NOTICE_CODE_INVALID",
  /** Too many wrong codes: a new one must be asked for. */
  AI_NOTICE_CODE_ATTEMPTS: "AI_NOTICE_CODE_ATTEMPTS",
  /** A code was sent a moment ago. */
  AI_NOTICE_CODE_TOO_SOON: "AI_NOTICE_CODE_TOO_SOON",
  /** The approval message misses a variable, or has one that does not exist. */
  AI_NOTICE_BODY_INVALID: "AI_NOTICE_BODY_INVALID",
  /** The two answers read the same, or are not one word each. */
  AI_NOTICE_WORDS_INVALID: "AI_NOTICE_WORDS_INVALID",
  /** The chat or the deal is already with who it is given to. */
  ASSIGNEE_UNCHANGED: "ASSIGNEE_UNCHANGED",
  /** The token may not send to this recipient. */
  RECIPIENT_NOT_ALLOWED: "RECIPIENT_NOT_ALLOWED",
  /** The token sends only to who already wrote to the device (its recipient
   *  rule is `known`), and this person never did. */
  RECIPIENT_NOT_KNOWN: "RECIPIENT_NOT_KNOWN",
  MEDIA_URL_NOT_ALLOWED: "MEDIA_URL_NOT_ALLOWED",

  // Contacts
  CONTACT_NOT_FOUND: "CONTACT_NOT_FOUND",
  /** Another live contact of the account has this e-mail. */
  CONTACT_EMAIL_TAKEN: "CONTACT_EMAIL_TAKEN",
  /** Another live contact of the account has this phone. */
  CONTACT_PHONE_TAKEN: "CONTACT_PHONE_TAKEN",
  /** A contact made by hand or imported needs an e-mail or a phone. */
  CONTACT_NEEDS_EMAIL_OR_PHONE: "CONTACT_NEEDS_EMAIL_OR_PHONE",
  /** Not a phone number of the country given (BR when none). */
  CONTACT_INVALID_PHONE: "CONTACT_INVALID_PHONE",
  CONTACT_INVALID_EMAIL: "CONTACT_INVALID_EMAIL",
  TAG_NOT_FOUND: "TAG_NOT_FOUND",
  /** The account already has a tag with this label, whatever its case. */
  TAG_LABEL_TAKEN: "TAG_LABEL_TAKEN",
  /** No import of contacts of the account has this id. */
  CONTACT_IMPORT_NOT_FOUND: "CONTACT_IMPORT_NOT_FOUND",
  /** The account already has an import of contacts running. */
  CONTACT_IMPORT_RUNNING: "CONTACT_IMPORT_RUNNING",
  /** The import is not waiting to start (it started, ended or was canceled). */
  CONTACT_IMPORT_NOT_PENDING: "CONTACT_IMPORT_NOT_PENDING",
  /** The file has no header, or no line after it. */
  CONTACT_IMPORT_EMPTY: "CONTACT_IMPORT_EMPTY",
  /** The file has more lines than one import takes. */
  CONTACT_IMPORT_TOO_MANY_ROWS: "CONTACT_IMPORT_TOO_MANY_ROWS",
  /** The mapping names a column the file lacks or a field that does not
   *  exist, or maps no e-mail nor phone. */
  CONTACT_IMPORT_INVALID_MAPPING: "CONTACT_IMPORT_INVALID_MAPPING",

  // Pipeline
  /** No group of the account has this id. */
  PIPELINE_GROUP_NOT_FOUND: "PIPELINE_GROUP_NOT_FOUND",
  /** No pipeline (origin) of the account has this id. */
  PIPELINE_NOT_FOUND: "PIPELINE_NOT_FOUND",
  /** The account already has a group with this name, whatever its case. */
  PIPELINE_GROUP_NAME_TAKEN: "PIPELINE_GROUP_NAME_TAKEN",
  /** The default group is never deleted. */
  PIPELINE_GROUP_DEFAULT: "PIPELINE_GROUP_DEFAULT",
  /** The account already has a pipeline with this name, whatever its case. */
  PIPELINE_NAME_TAKEN: "PIPELINE_NAME_TAKEN",
  /** Base and Concluído are never renamed, recolored, moved or deleted. */
  PIPELINE_STAGE_FIXED: "PIPELINE_STAGE_FIXED",
  /** A stage that is not one of the origin's. */
  PIPELINE_STAGE_NOT_FOUND: "PIPELINE_STAGE_NOT_FOUND",
  /** An open deal goes to a stage other than Concluído; a won or lost one
   *  only to Concluído. */
  DEAL_STATUS_STAGE_MISMATCH: "DEAL_STATUS_STAGE_MISMATCH",
  /** No deal of the account has this id. */
  DEAL_NOT_FOUND: "DEAL_NOT_FOUND",
  LOST_REASON_NOT_FOUND: "LOST_REASON_NOT_FOUND",
  /** No webhook of the account (or, on the public URL, at all) has this id. */
  PIPELINE_WEBHOOK_NOT_FOUND: "PIPELINE_WEBHOOK_NOT_FOUND",
  /** The webhook is paused: submissions are refused until it is turned on. */
  PIPELINE_WEBHOOK_PAUSED: "PIPELINE_WEBHOOK_PAUSED",
  /** The webhook requires a token and the submission gave none, or another. */
  PIPELINE_WEBHOOK_TOKEN_INVALID: "PIPELINE_WEBHOOK_TOKEN_INVALID",
  /** The submission is not a JSON object. */
  PIPELINE_WEBHOOK_PAYLOAD_INVALID: "PIPELINE_WEBHOOK_PAYLOAD_INVALID",
  /** The mapped keys gave neither a valid phone nor an e-mail. */
  PIPELINE_WEBHOOK_CONTACT_UNREACHABLE: "PIPELINE_WEBHOOK_CONTACT_UNREACHABLE",
  /** The field mapping repeats a field, or maps neither the phone nor the e-mail. */
  PIPELINE_WEBHOOK_INVALID_MAPPING: "PIPELINE_WEBHOOK_INVALID_MAPPING",
  /** The pipeline already has the most webhooks it can. */
  PIPELINE_WEBHOOK_LIMIT: "PIPELINE_WEBHOOK_LIMIT",

  // Custom fields
  /** No live model of the account has this id. */
  CUSTOM_FIELD_TEMPLATE_NOT_FOUND: "CUSTOM_FIELD_TEMPLATE_NOT_FOUND",
  CUSTOM_FIELD_TEMPLATE_NAME_TAKEN: "CUSTOM_FIELD_TEMPLATE_NAME_TAKEN",
  /** 409: the model changed since it was read. */
  CUSTOM_FIELD_TEMPLATE_CHANGED: "CUSTOM_FIELD_TEMPLATE_CHANGED",
  /** 409: the account has its most models (`details.max`). */
  CUSTOM_FIELD_TEMPLATE_LIMIT: "CUSTOM_FIELD_TEMPLATE_LIMIT",
  /** 409: the record has its most models, or that many already apply by
   *  themselves to new ones (`details.max`). */
  CUSTOM_FIELD_RECORD_LIMIT: "CUSTOM_FIELD_RECORD_LIMIT",
  /** The field is not one of a model linked to the record. */
  CUSTOM_FIELD_NOT_FOUND: "CUSTOM_FIELD_NOT_FOUND",
  /** 409: an archived model is brought back before it is changed or linked. */
  CUSTOM_FIELD_TEMPLATE_ARCHIVED: "CUSTOM_FIELD_TEMPLATE_ARCHIVED",
  /** 422: an answer or a default value does not fit the field
   *  (`details.fields`: their labels). */
  CUSTOM_FIELD_VALUE_INVALID: "CUSTOM_FIELD_VALUE_INVALID",
  /** 422: required fields left blank on a new record (`details.fields`). */
  CUSTOM_FIELD_REQUIRED: "CUSTOM_FIELD_REQUIRED",

  // E-mail marketing
  /** MillionSend refused the API key. */
  EMAIL_PROVIDER_KEY_INVALID: "EMAIL_PROVIDER_KEY_INVALID",
  /** The sender's domain is not a domain of the key that can send campaigns
   *  (`details.sendingDomains` lists the ones that can). */
  EMAIL_PROVIDER_DOMAIN_NOT_VERIFIED: "EMAIL_PROVIDER_DOMAIN_NOT_VERIFIED",
  /** The account has no MillionSend connection. */
  EMAIL_PROVIDER_NOT_CONNECTED: "EMAIL_PROVIDER_NOT_CONNECTED",
  /** MillionSend did not answer, or failed. */
  EMAIL_PROVIDER_UNAVAILABLE: "EMAIL_PROVIDER_UNAVAILABLE",
  /** MillionSend refused the e-mail (`details.reason` is its error name). */
  EMAIL_PROVIDER_REJECTED: "EMAIL_PROVIDER_REJECTED",
  EMAIL_TEMPLATE_NOT_FOUND: "EMAIL_TEMPLATE_NOT_FOUND",
  /** 422: the template's HTML cannot be saved; `details.reason` says why
   *  (`EmailTemplateHtmlRefusal`). */
  EMAIL_TEMPLATE_HTML_REFUSED: "EMAIL_TEMPLATE_HTML_REFUSED",
  /** Its subject or HTML has a variable Pingo does not know. */
  EMAIL_TEMPLATE_VARIABLE_REFUSED: "EMAIL_TEMPLATE_VARIABLE_REFUSED",
  /** 503: the saved MillionSend key could not be read here (the API's own
   *  cipher), not a key MillionSend refused. */
  EMAIL_CONNECTION_KEY_UNREADABLE: "EMAIL_CONNECTION_KEY_UNREADABLE",
  /** 422: the daily limit asked is above the MillionSend plan's daily quota
   *  (`details.max`). */
  EMAIL_DAILY_LIMIT_ABOVE_PLAN: "EMAIL_DAILY_LIMIT_ABOVE_PLAN",
  EMAIL_CAMPAIGN_NOT_FOUND: "EMAIL_CAMPAIGN_NOT_FOUND",
  /** 409: the campaign's status does not allow it (`details.status`). */
  EMAIL_CAMPAIGN_INVALID_STATE: "EMAIL_CAMPAIGN_INVALID_STATE",
  /** 422: less than 5 minutes or more than 90 days ahead (`details.reason`). */
  EMAIL_CAMPAIGN_SCHEDULE_INVALID: "EMAIL_CAMPAIGN_SCHEDULE_INVALID",
  /** 422: no contact of the audience has an e-mail. */
  EMAIL_CAMPAIGN_AUDIENCE_EMPTY: "EMAIL_CAMPAIGN_AUDIENCE_EMPTY",
  /** 422: more contacts than a campaign takes (`details.max`). */
  EMAIL_CAMPAIGN_AUDIENCE_TOO_LARGE: "EMAIL_CAMPAIGN_AUDIENCE_TOO_LARGE",
  /** 409: the account has its most open campaigns (draft, scheduled,
   *  sending or paused; `details.max`). */
  EMAIL_CAMPAIGN_LIMIT_REACHED: "EMAIL_CAMPAIGN_LIMIT_REACHED",
  /** 409: the API's public URL (`API_PUBLIC_URL`) is not a public https URL,
   *  so MillionSend cannot deliver the webhook there. */
  EMAIL_WEBHOOK_URL_UNUSABLE: "EMAIL_WEBHOOK_URL_UNUSABLE",

  // OAuth (the authorization server of the MCP connections)
  /** 400: no such client, or its metadata document could not be read or is
   *  not valid. */
  OAUTH_CLIENT_INVALID: "OAUTH_CLIENT_INVALID",
  /** 400: the redirect URI is not one the client registered. */
  OAUTH_REDIRECT_URI_INVALID: "OAUTH_REDIRECT_URI_INVALID",
  /** 400: the authorization request breaks the protocol (no PKCE S256, another
   *  response type, a resource that is not this MCP server). */
  OAUTH_REQUEST_INVALID: "OAUTH_REQUEST_INVALID",
  /** 409: the agent chosen for the connection does not exist, is turned off,
   *  or is not the one the MCP URL names. */
  OAUTH_AGENT_UNAVAILABLE: "OAUTH_AGENT_UNAVAILABLE",
  OAUTH_GRANT_NOT_FOUND: "OAUTH_GRANT_NOT_FOUND",

  // Transport-level (HTTP status defaults). Used by AppError subclasses and by
  // middleware that responds outside of a thrown AppError (rate-limit, 404
  // fallback).
  BAD_REQUEST: "BAD_REQUEST",
  UNAUTHORIZED: "UNAUTHORIZED",
  FORBIDDEN: "FORBIDDEN",
  NOT_FOUND: "NOT_FOUND",
  CONFLICT: "CONFLICT",
  VALIDATION_ERROR: "VALIDATION_ERROR",
  TOO_MANY_REQUESTS: "TOO_MANY_REQUESTS",
  RATE_LIMIT: "RATE_LIMIT",
  INTERNAL_ERROR: "INTERNAL_ERROR",
  SERVICE_UNAVAILABLE: "SERVICE_UNAVAILABLE",
} as const;

export type ErrorCode = (typeof ErrorCodes)[keyof typeof ErrorCodes];
