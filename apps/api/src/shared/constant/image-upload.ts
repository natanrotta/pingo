import {
  ALLOWED_IMAGE_MIME_TYPES,
  type AllowedImageMimeType,
} from "@pingo/shared-types";

/**
 * The image MIME allowlist for uploaded images (declared once in
 * `@pingo/shared-types`, which the web also checks before sending). The
 * upload middleware rejects everything else at the edge.
 */
export { ALLOWED_IMAGE_MIME_TYPES, type AllowedImageMimeType };

export function isAllowedImageMimeType(
  value: string,
): value is AllowedImageMimeType {
  return (ALLOWED_IMAGE_MIME_TYPES as readonly string[]).includes(value);
}
