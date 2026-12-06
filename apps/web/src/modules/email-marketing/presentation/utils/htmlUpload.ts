import { EMAIL_TEMPLATE_LIMITS } from "@pingo/shared-types";

export type HtmlUploadError = "type" | "size";

export type HtmlUploadCheck = { ok: true } | { ok: false; error: HtmlUploadError };

const isHtml = (file: File) =>
  file.type === "text/html" || /\.html?$/i.test(file.name);

/** An `.html` file up to the size a template may have. */
export function checkHtmlUpload(file: File): HtmlUploadCheck {
  if (!isHtml(file)) return { ok: false, error: "type" };
  if (file.size > EMAIL_TEMPLATE_LIMITS.htmlBytes) {
    return { ok: false, error: "size" };
  }
  return { ok: true };
}

/** The size of `html` once sent (UTF-8). */
export const htmlBytes = (html: string) => new TextEncoder().encode(html).length;

/** The file's text, read as UTF-8. */
export function readHtmlFile(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result ?? ""));
    reader.onerror = () => reject(reader.error);
    reader.readAsText(file, "utf-8");
  });
}
