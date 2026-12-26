import { z } from "zod";

const id = z.string().trim().min(1).max(200);

const refs = {
  dealId: id.optional(),
  contactId: id.optional(),
  chatId: id.optional(),
};

/** What `context_get` starts from: one of the three. */
export const ContextGetArgsSchema = z
  .object(refs)
  .strict()
  .refine((args) => Object.values(args).filter(Boolean).length === 1, {
    message: "Pass one of dealId, contactId or chatId",
  });

export type ContextGetArgs = z.infer<typeof ContextGetArgsSchema>;
