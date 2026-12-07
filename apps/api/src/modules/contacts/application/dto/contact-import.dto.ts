import { z } from "zod";
import { CONTACT_IMPORT_FIELDS } from "@pingo/shared-types";

/** As many columns as a file sensibly has; a mapping past it was made up. */
const MAX_MAPPED_COLUMNS = 200;

/** `POST /contacts/imports/:id/start`: each column of the file the screen
 *  mapped → its field. The use case checks it against the file. */
export const StartContactImportDTOSchema = z
  .object({
    mapping: z
      .record(z.string().min(1).max(200), z.enum(CONTACT_IMPORT_FIELDS))
      .refine((value) => Object.keys(value).length <= MAX_MAPPED_COLUMNS),
  })
  .strict();

export type StartContactImportDTO = z.infer<typeof StartContactImportDTOSchema>;

/** `GET /contacts/imports?cursor&limit`. */
export const ListContactImportsDTOSchema = z
  .object({
    cursor: z.string().min(1).max(100).optional(),
    limit: z.coerce.number().int().min(1).max(50).default(20),
  })
  .strict();

export type ListContactImportsDTO = z.infer<typeof ListContactImportsDTOSchema>;
