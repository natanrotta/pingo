/**
 * The public REST API (`/api/v1`) an integration drives with its `pgo_`
 * token: one entry per route of `apps/api/.../public-api.routes.ts`. The
 * reference page ("API e MCP › Referência") and the Postman collection are
 * both built from this list: keep it in step with the routes.
 *
 * The descriptions are API documentation, in English like the MCP tools and
 * the collection a developer imports.
 */

export type RestMethod = "GET" | "POST" | "DELETE";

export const REST_GROUPS = [
  "devices",
  "chats",
  "messages",
  "media",
  "templates",
  "interactions",
  "contacts",
  "agents",
] as const;
export type RestGroup = (typeof REST_GROUPS)[number];

export interface RestHeader {
  key: string;
  value: string;
  description: string;
}

export interface RestEndpoint {
  /** Unique: the anchor of the reference and the key of a list. */
  id: string;
  group: RestGroup;
  name: string;
  method: RestMethod;
  /** After the base URL; `{deviceId}` and the like are filled in by the caller. */
  path: string;
  description: string;
  /** An example JSON body. */
  body?: unknown;
  /** The body is the file itself, of this type. */
  fileBody?: { contentType: string };
  headers?: RestHeader[];
  /** Refused to an agent's token: only a token of the whole account. */
  needsAccountToken?: boolean;
  /** Only on a device that has it in its `capabilities`. */
  capability?: string;
}

const IDEMPOTENCY: RestHeader = {
  key: "Idempotency-Key",
  value: "{{$guid}}",
  description:
    "Optional. The same key never sends twice: a retry with it returns the first answer.",
};

const send = (
  id: string,
  name: string,
  message: unknown,
  to: unknown = { chatId: "{{chatId}}" },
  description = "Queues a message (202): it is NOT delivered yet. Follow it with Get message or the message webhooks.",
): RestEndpoint => ({
  id,
  group: "messages",
  name,
  method: "POST",
  path: "/devices/{deviceId}/messages",
  description,
  body: { to, message },
  headers: [IDEMPOTENCY],
  needsAccountToken: true,
});

export const REST_ENDPOINTS: RestEndpoint[] = [
  {
    id: "devices-list",
    group: "devices",
    name: "List devices",
    method: "GET",
    path: "/devices",
    description:
      "The devices the token can use, their status, and what each can send and do (`capabilities`). Anything else is refused with CHANNEL_NOT_SUPPORTED.",
  },
  {
    id: "devices-updates",
    group: "devices",
    name: "Get updates",
    method: "GET",
    path: "/devices/{deviceId}/updates",
    description:
      "What happened since `?cursor=`: keep the returned `cursor` for the next call. `?waitSeconds=` (up to 20) waits for something new.",
  },
  {
    id: "chats-list",
    group: "chats",
    name: "List chats",
    method: "POST",
    path: "/devices/{deviceId}/chats/list",
    description:
      "The device's chats, most recent first. A read is a POST so that chat ids (a jid can hold a phone number) stay out of URLs.",
    body: { limit: 50 },
  },
  {
    id: "chats-messages",
    group: "chats",
    name: "List messages",
    method: "POST",
    path: "/devices/{deviceId}/chats/messages",
    description: "The messages of one chat, newest first.",
    body: { chatId: "{{chatId}}" },
  },
  {
    id: "chats-search",
    group: "chats",
    name: "Search messages",
    method: "POST",
    path: "/devices/{deviceId}/chats/search",
    description: "Messages of the device that contain the words.",
    body: { query: "invoice" },
  },
  {
    id: "chats-read",
    group: "chats",
    name: "Mark as read",
    method: "POST",
    path: "/devices/{deviceId}/chats/read",
    description: "The other side sees the ticks: it is an action, not a read.",
    body: { chatId: "{{chatId}}" },
    needsAccountToken: true,
    capability: "markRead",
  },
  send("messages-text", "Send text", {
    type: "text",
    text: "Hello from Pingo",
  }),
  send(
    "messages-text-phone",
    "Send text to a phone",
    { type: "text", text: "Hello from Pingo" },
    { phone: "{{phone}}" },
    "Starts a conversation by the number (E.164, digits only). On WhatsApp Official, only a template opens one.",
  ),
  send("messages-file", "Send a file", {
    type: "document",
    media: { id: "{{mediaId}}" },
    fileName: "document.pdf",
    caption: "Optional caption",
  }),
  send("messages-location", "Send a location", {
    type: "location",
    location: { latitude: -23.5614, longitude: -46.6559, name: "Office" },
  }),
  send("messages-contacts", "Send a contact card", {
    type: "contacts",
    contacts: [{ name: "Ana", phones: ["5511999999999"] }],
  }),
  send("messages-buttons", "Send reply buttons (official)", {
    type: "buttons",
    text: "Can I confirm your booking for Saturday?",
    buttons: [
      { id: "yes", title: "Confirm" },
      { id: "change", title: "Change the time" },
    ],
  }),
  send("messages-list", "Send a list (official)", {
    type: "list",
    text: "Which service do you want?",
    buttonText: "See services",
    sections: [
      {
        title: "Hair",
        rows: [
          { id: "cut", title: "Haircut", description: "40 min" },
          { id: "color", title: "Coloring", description: "2 h" },
        ],
      },
    ],
  }),
  send("messages-cta", "Send a link button (official)", {
    type: "cta_url",
    text: "Your order is on its way.",
    buttonText: "Track it",
    url: "https://example.com/order",
  }),
  send("messages-template", "Send template", {
    type: "template",
    templateId: "{{templateId}}",
    variables: { "body.1": "Ana" },
  }),
  {
    id: "messages-get",
    group: "messages",
    name: "Get message",
    method: "GET",
    path: "/devices/{deviceId}/messages/{messageId}",
    description:
      "Where a send is, by the `messageId` it returned. 202 never meant delivered.",
  },
  {
    id: "messages-resend",
    group: "messages",
    name: "Resend",
    method: "POST",
    path: "/devices/{deviceId}/messages/{messageId}/resend",
    description:
      "A new send of one that failed: nothing sends it again by itself.",
    needsAccountToken: true,
  },
  {
    id: "messages-react",
    group: "messages",
    name: "React",
    method: "POST",
    path: "/devices/{deviceId}/messages/{messageId}/reactions",
    description: 'Reacts with an emoji; `""` takes the reaction back.',
    body: { emoji: "👍" },
    headers: [IDEMPOTENCY],
    needsAccountToken: true,
    capability: "react",
  },
  {
    id: "messages-delete",
    group: "messages",
    name: "Delete",
    method: "DELETE",
    path: "/devices/{deviceId}/messages/{messageId}",
    description:
      "`?for=me` (default) deletes it only in Pingo, with its file (204). `?for=everyone`, where the channel can and only for one of ours from the last 60 hours, is queued like a send (202): follow it with Get message.",
    needsAccountToken: true,
  },
  {
    id: "messages-media",
    group: "messages",
    name: "Download its file",
    method: "GET",
    path: "/devices/{deviceId}/messages/{messageId}/media",
    description:
      "The file of a message, as a download. Its declared type is in `X-Media-Type`.",
  },
  {
    id: "media-upload",
    group: "media",
    name: "Upload a file",
    method: "POST",
    path: "/media",
    description:
      "The body is the file itself and `Content-Type` its MIME type; `Content-Length` is required. Put the returned `id` in the `media` of a message, from any device of the account, for 24 hours.",
    fileBody: { contentType: "application/pdf" },
    headers: [
      {
        key: "X-File-Name",
        value: "document.pdf",
        description: "Optional, URL-encoded.",
      },
    ],
    needsAccountToken: true,
  },
  {
    id: "templates-list",
    group: "templates",
    name: "List templates",
    method: "GET",
    path: "/devices/{deviceId}/templates",
    description:
      "Send only the ones with `canSend`, and fill in all of their `variables`.",
    capability: "templates",
  },
  {
    id: "interactions-list",
    group: "interactions",
    name: "List comments and mentions",
    method: "POST",
    path: "/devices/{deviceId}/interactions/list",
    description: "The Instagram comments and mentions of the device.",
    body: { limit: 50 },
    capability: "comments",
  },
  {
    id: "interactions-get",
    group: "interactions",
    name: "Get one",
    method: "GET",
    path: "/devices/{deviceId}/interactions/{interactionId}",
    description: "One comment or mention, with its replies.",
    capability: "comments",
  },
  {
    id: "interactions-reply",
    group: "interactions",
    name: "Reply",
    method: "POST",
    path: "/devices/{deviceId}/interactions/{interactionId}/reply",
    description:
      "`PUBLIC` answers under the comment; `PRIVATE` sends one direct message, once, within 7 days.",
    body: { kind: "PUBLIC", text: "Thank you!" },
    headers: [{ ...IDEMPOTENCY, description: "Required." }],
    needsAccountToken: true,
    capability: "comments",
  },
  {
    id: "bulk-operations-get",
    group: "contacts",
    name: "Check bulk operation",
    method: "GET",
    path: "/bulk-operations/{operationId}",
    description:
      "Read progress, completion status and up to 100 failure samples using the same account token. Results expire after 30 days.",
    needsAccountToken: true,
  },
  {
    id: "contacts-import",
    group: "contacts",
    name: "Import contacts",
    method: "POST",
    path: "/contacts/import",
    description:
      "Up to 500 lines, each with an email or a phone. A contact that exists (same email, else same phone) is filled, never duplicated: sending the same list again is safe. Missing tags are created, up to 20 per import. Returns HTTP 202 with the operation id.",
    body: {
      contacts: [
        { name: "Ana", email: "ana@example.com", tags: ["Lead"] },
        { phone: "5548999999999", country: "BR" },
      ],
    },
    needsAccountToken: true,
  },
  {
    id: "contacts-list",
    group: "contacts",
    name: "List contacts",
    method: "POST",
    path: "/contacts/list",
    description: "The account's contacts, shared by all of its devices.",
    body: { limit: 50 },
  },
  {
    id: "contacts-tag",
    group: "contacts",
    name: "Tag contacts",
    method: "POST",
    path: "/contacts/tag",
    description:
      "Adds or removes a tag on many contacts at once. Returns HTTP 202 with the operation id.",
    body: {
      contactIds: ["{{contactId}}"],
      action: "addTag",
      tagId: "{{tagId}}",
    },
    needsAccountToken: true,
  },
  {
    id: "tags-list",
    group: "contacts",
    name: "List tags",
    method: "GET",
    path: "/tags",
    description: "The account's tags, with how many contacts each has.",
  },
  {
    id: "agents-list",
    group: "agents",
    name: "List agents",
    method: "GET",
    path: "/agents",
    description:
      "The account's agents and their policies: what an orchestrator reads to give each agent only the tools it may use.",
  },
  {
    id: "agents-get",
    group: "agents",
    name: "Get an agent",
    method: "GET",
    path: "/agents/{agentKey}",
    description:
      "One agent by its key, with what each action of its policy does: runs, waits for approval, or is refused.",
  },
];

/** The path with Postman's variables: `{deviceId}` → `{{deviceId}}`. */
export const postmanPath = (path: string): string =>
  path.replace(/\{(\w+)\}/g, "{{$1}}");
