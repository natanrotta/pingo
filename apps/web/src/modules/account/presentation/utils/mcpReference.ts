import type { McpToolReferenceDTO } from "@pingo/shared-types";

/** The domains the MCP tools are shown in, in this order. */
export const MCP_GROUPS = [
  "account",
  "channels",
  "chats",
  "contacts",
  "customFields",
  "deals",
  "email",
  "reports",
  "other",
] as const;
export type McpGroup = (typeof MCP_GROUPS)[number];

/** The first prefix that matches decides: `pipeline_groups_` before `pipelines_`. */
const PREFIXES: [McpGroup, string[]][] = [
  [
    "account",
    [
      "account_",
      "bulk_operations_",
      "my_work",
      "work_",
      "events_",
      "agents_",
      "actions_",
    ],
  ],
  ["channels", ["devices_", "templates_", "updates_", "media_"]],
  ["chats", ["chats_", "messages_", "instagram_"]],
  ["customFields", ["custom_field_templates_"]],
  ["contacts", ["contacts_", "tags_"]],
  ["deals", ["deals_", "pipelines_", "pipeline_groups_", "pipeline_"]],
  ["email", ["email_"]],
  ["reports", ["reports_"]],
];

export function mcpGroupOf(name: string): McpGroup {
  for (const [group, prefixes] of PREFIXES) {
    if (prefixes.some((prefix) => name.startsWith(prefix))) return group;
  }
  return "other";
}

export interface McpParam {
  name: string;
  /** "string", "integer", "string[]", "enum"… as the schema says. */
  type: string;
  required: boolean;
  description: string;
  /** The values it takes, when the schema lists them. */
  values: string[];
}

type Schema = {
  type?: string | string[];
  description?: string;
  enum?: unknown[];
  items?: Schema;
  oneOf?: Schema[];
  anyOf?: Schema[];
};

function typeOf(schema: Schema): string {
  if (schema.enum) return "enum";
  if (Array.isArray(schema.type)) return schema.type.join(" | ");
  if (schema.type === "array") {
    return `${schema.items ? typeOf(schema.items) : "any"}[]`;
  }
  if (schema.type) return schema.type;
  const options = schema.oneOf ?? schema.anyOf;
  if (options) return options.map(typeOf).join(" | ");
  return "any";
}

/** The arguments of a tool, the required ones first. */
export function mcpParams(tool: McpToolReferenceDTO): McpParam[] {
  const required = new Set(tool.inputSchema.required ?? []);
  return Object.entries(tool.inputSchema.properties)
    .map(([name, raw]) => {
      const schema = (raw ?? {}) as Schema;
      return {
        name,
        type: typeOf(schema),
        required: required.has(name),
        description: schema.description ?? "",
        values: (schema.enum ?? []).map(String),
      };
    })
    .sort((a, b) => Number(b.required) - Number(a.required));
}

const SAMPLE: Record<string, unknown> = {
  string: "…",
  integer: 1,
  number: 1,
  boolean: true,
  object: {},
};

/** A `tools/call` with its required arguments, to copy and fill in. */
export function mcpExampleCall(tool: McpToolReferenceDTO): string {
  const args: Record<string, unknown> = Object.fromEntries(
    mcpParams(tool)
      .filter(({ required }) => required)
      .map(({ name, type, values }) => [
        name,
        values[0] ?? (type.endsWith("[]") ? [] : (SAMPLE[type] ?? "…")),
      ]),
  );
  if (tool.name === "custom_field_templates_create") {
    args["name"] = "CRM";
    args["fields"] = [
      { label: "Plan", type: "OPTION", options: ["Basic", "Pro"] },
    ];
  }
  if (
    tool.name === "contacts_link_template" ||
    tool.name === "deals_link_template"
  ) {
    args["templateId"] = "<template-id>";
    args["ids"] = ["<id-1>", "<id-2>"];
  }
  return JSON.stringify(
    {
      jsonrpc: "2.0",
      id: 1,
      method: "tools/call",
      params: { name: tool.name, arguments: args },
    },
    null,
    2,
  );
}
