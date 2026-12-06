import { html as beautifyHtml } from "js-beautify";

/**
 * The HTML laid out to be read and edited: one element per line, indented by
 * two spaces. Inline elements and the text inside them stay on their line, so
 * what the e-mail shows does not change.
 */
export function formatHtml(source: string): string {
  if (!source.trim()) return source;
  return beautifyHtml(source, {
    indent_size: 2,
    wrap_line_length: 0,
    preserve_newlines: false,
    end_with_newline: false,
    indent_inner_html: true,
    extra_liners: [],
  });
}

/** Whether two HTMLs differ in more than spacing: what the API's sanitizer
 *  changed, beyond where it put the line breaks. */
export const differsBeyondSpacing = (a: string, b: string) =>
  a.replace(/\s+/g, "") !== b.replace(/\s+/g, "");
