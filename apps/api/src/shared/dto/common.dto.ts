import { z } from "zod";
import { PICKER_PAGE_SIZE } from "@pingo/shared-types";

/**
 * Request schemas every module shares. No custom messages on purpose: a
 * schema-level message overrides the per-request `errorMap`, which is what
 * localizes validation errors (`validate-request.middleware.ts`) — plain
 * checks are the only way the `validation:string.uuid` translation applies.
 */

/** `/:id` route param — a UUID. */
export const UuidParamSchema = z.object({
  id: z.string().uuid(),
});

export type UuidParam = z.infer<typeof UuidParamSchema>;

/** The query of a picker's list (`GET ?search&cursor&limit`): a piece of the
 *  label (blank is none), the `nextCursor` of the previous page, 1–100 items
 *  (`PICKER_PAGE_SIZE` when not given). */
export const PickerPageQuerySchema = z
  .object({
    search: z
      .string()
      .trim()
      .max(200)
      .transform((term) => term || undefined)
      .optional(),
    cursor: z.string().min(1).max(1000).optional(),
    limit: z.coerce.number().int().min(1).max(100).default(PICKER_PAGE_SIZE),
  })
  .strict();

export type PickerPageQuery = z.infer<typeof PickerPageQuerySchema>;
