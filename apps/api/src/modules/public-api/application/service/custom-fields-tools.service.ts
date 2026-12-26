import { BulkOperations } from "@modules/bulk/application/bulk-operations";
import { ForbiddenError } from "@shared/error";
import { container } from "tsyringe";
import { z } from "zod";
import { ListCustomFieldTemplatesUseCase } from "@modules/custom-fields/application/use-case/templates";
import { wrapUntrusted } from "./untrusted-data.builder";
import type { WhatsAppTool } from "./whatsapp-tools.service";
export const CUSTOM_FIELDS_TOOLS: WhatsAppTool[] = [
  {
    name: "bulk_operations_get",
    title: "Check a bulk operation",
    description:
      "Read this agent's operation by id. Returns processed, failed, status, and up to 100 failure samples. An approved action can also be found by its actionId.",
    readOnly: true,
    inputSchema: {
      type: "object",
      required: ["id"],
      properties: { id: { type: "string" } },
      additionalProperties: false,
    },
    async run(raw, { access, agent }) {
      if (!agent) throw new ForbiddenError();
      const { id } = z.object({ id: z.string().uuid() }).strict().parse(raw);
      const result = await container
        .resolve(BulkOperations)
        .get({ accountId: access.accountId, agentId: agent.id }, id);
      if (
        access.features &&
        !access.features.includes(
          result.kind === "contact" ? "CONTACTS" : "PIPELINE",
        )
      )
        throw new ForbiddenError();
      return [{ type: "text", text: wrapUntrusted(result) }];
    },
  },
  {
    name: "custom_field_templates_list",
    title: "List custom field templates",
    description:
      "Active templates for contacts_link_template and deals_link_template, with their field labels.",
    readOnly: true,
    inputSchema: {
      type: "object",
      properties: {},
      additionalProperties: false,
    },
    async run(raw, { access }) {
      z.object({})
        .strict()
        .parse(raw ?? {});
      const templates = await container
        .resolve(ListCustomFieldTemplatesUseCase)
        .execute(access.accountId);
      return [
        {
          type: "text",
          text: wrapUntrusted(
            templates
              .filter((t) => !t.isArchived)
              .map(({ id, name, fields }) => ({
                id,
                name,
                fields: fields.map((f) => f.label),
              })),
          ),
        },
      ];
    },
  },
];
