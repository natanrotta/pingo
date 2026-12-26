/**
 * Builds a Postman Collection v2.1 for the public Pingo API (`/api/v1`) — the
 * surface an external integration drives with its `pgo_` token. Every request
 * inherits collection-level Bearer auth (`{{token}}`) and uses `{{baseUrl}}`,
 * `{{deviceId}}` and `{{phone}}` variables so the file is import-and-run.
 *
 * Built from `REST_ENDPOINTS` (`publicApiReference.ts`), the list the reference
 * page shows too: a route added there is in both.
 */

interface PostmanUrl {
  raw: string;
  host: string[];
  path: string[];
}

interface PostmanRequest {
  method: "GET" | "POST" | "DELETE";
  header: { key: string; value: string }[];
  url: PostmanUrl;
  description?: string;
  body?:
    | {
        mode: "raw";
        raw: string;
        options: { raw: { language: "json" } };
      }
    /** The file itself, which is chosen in Postman. */
    | { mode: "file"; file: { src: string } };
}

interface PostmanItem {
  name: string;
  request?: PostmanRequest;
  item?: PostmanItem[];
}

export interface PostmanCollection {
  info: {
    name: string;
    schema: string;
    description: string;
  };
  auth: {
    type: "bearer";
    bearer: { key: string; value: string; type: "string" }[];
  };
  variable: { key: string; value: string; type?: "string" }[];
  item: PostmanItem[];
}

import {
  postmanPath,
  REST_ENDPOINTS,
  REST_GROUPS,
  type RestEndpoint,
  type RestGroup,
} from "@/modules/account/presentation/utils/publicApiReference";

const FOLDERS: Record<RestGroup, string> = {
  devices: "Devices",
  chats: "Chats",
  messages: "Messages",
  media: "Media",
  templates: "Templates",
  interactions: "Interactions",
  contacts: "Contacts",
  agents: "Agents",
};

function url(path: string): PostmanUrl {
  const segments = postmanPath(path).split("/").filter(Boolean);
  return {
    raw: ["{{baseUrl}}", ...segments].join("/"),
    host: ["{{baseUrl}}"],
    path: segments,
  };
}

function toItem(endpoint: RestEndpoint): PostmanItem {
  const headers = (endpoint.headers ?? []).map(({ key, value }) => ({
    key,
    value,
  }));
  if (endpoint.fileBody) {
    return {
      name: endpoint.name,
      request: {
        method: endpoint.method,
        header: [
          { key: "Content-Type", value: endpoint.fileBody.contentType },
          ...headers,
        ],
        url: url(endpoint.path),
        description: endpoint.description,
        body: { mode: "file", file: { src: "" } },
      },
    };
  }
  return {
    name: endpoint.name,
    request: {
      method: endpoint.method,
      header:
        endpoint.body === undefined
          ? headers
          : [{ key: "Content-Type", value: "application/json" }, ...headers],
      url: url(endpoint.path),
      description: endpoint.description,
      ...(endpoint.body !== undefined && {
        body: {
          mode: "raw" as const,
          raw: JSON.stringify(endpoint.body, null, 2),
          options: { raw: { language: "json" as const } },
        },
      }),
    },
  };
}

/**
 * @param baseUrl absolute public API base, e.g. `https://api.example.com/api/v1`
 *                — becomes the default of the `{{baseUrl}}` variable.
 */
export function buildPostmanCollection(baseUrl: string): PostmanCollection {
  return {
    info: {
      name: "Pingo API",
      schema:
        "https://schema.getpostman.com/json/collection/v2.1.0/collection.json",
      description:
        'Public Pingo API (/api/v1), the same for WhatsApp, WhatsApp Official and Instagram devices. Set the `token` variable to your `pgo_` API token and `deviceId` to a device id. A chat is named by its `chatId` (any device) or, on WhatsApp, by its `chatJid`; a new conversation by a `phone` (E.164, e.g. 5548999999999). "List devices" says what each device can send and do (`capabilities`): anything else is refused with CHANNEL_NOT_SUPPORTED. A file is sent by uploading it first ("Upload a file") and putting its `id` in `media`. The same `Idempotency-Key` never sends twice.',
    },
    auth: {
      type: "bearer",
      bearer: [{ key: "token", value: "{{token}}", type: "string" }],
    },
    variable: [
      { key: "baseUrl", value: baseUrl, type: "string" },
      ...[
        "token",
        "deviceId",
        "phone",
        "chatId",
        "chatJid",
        "messageId",
        "mediaId",
        "templateId",
        "interactionId",
        "operationId",
        "contactId",
        "tagId",
        "agentKey",
      ].map((key) => ({ key, value: "", type: "string" as const })),
    ],
    item: REST_GROUPS.map((group) => ({
      name: FOLDERS[group],
      item: REST_ENDPOINTS.filter((endpoint) => endpoint.group === group).map(
        toItem,
      ),
    })),
  };
}
