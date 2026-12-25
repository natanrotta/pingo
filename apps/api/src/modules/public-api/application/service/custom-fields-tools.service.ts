import { container } from "tsyringe";
import { z } from "zod";
import { ListCustomFieldTemplatesUseCase } from "@modules/custom-fields/application/use-case/templates";
import { wrapUntrusted } from "./untrusted-data.builder";
import type { WhatsAppTool } from "./whatsapp-tools.service";
export const CUSTOM_FIELDS_TOOLS: WhatsAppTool[] = [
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
