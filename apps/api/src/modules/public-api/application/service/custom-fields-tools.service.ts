import { customFieldTemplatesListOutput } from "./crm-outputs";
import { READS } from "@modules/public-api/application/service/tool-hints";
import { container } from "tsyringe";
import { z } from "zod";
import { ListCustomFieldTemplatesUseCase } from "@modules/custom-fields/application/use-case/templates";
import { readTool } from "./read-tool.builder";
import { wholeUntrusted } from "./tool-answer";
import type { WhatsAppTool } from "./whatsapp-tools.service";
export const CUSTOM_FIELDS_TOOLS: WhatsAppTool[] = [
  readTool({
    name: "custom_field_templates_list",
    hints: READS,
    output: customFieldTemplatesListOutput,
    title: "List custom field templates",
    description:
      "Active templates for contacts_link_template and deals_link_template, with their field labels.",
    properties: {},
    args: z.object({}).strict(),
    run: async (_args, { access }) => {
      const templates = await container
        .resolve(ListCustomFieldTemplatesUseCase)
        .execute(access.accountId);
      return wholeUntrusted(
        templates
          .filter((t) => !t.isArchived)
          .map(({ id, name, fields }) => ({
            id,
            name,
            fields: fields.map((f) => f.label),
          })),
      );
    },
  }),
];
