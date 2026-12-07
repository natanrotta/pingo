/**
 * Rich text kept as HTML, cut to the few marks the editor makes: paragraphs,
 * line breaks, bold, italic, underline, strike, lists and links. Anything
 * else (scripts, styles, attributes, unknown tags) is dropped, its text kept:
 * what an editor or a paste brings in, and what the server sends back, is
 * always this small, safe subset before it reaches the page.
 */

/** Tag → the tag it is kept as. */
const KEPT: Readonly<Record<string, string>> = {
  P: "p",
  DIV: "p",
  BR: "br",
  STRONG: "strong",
  B: "strong",
  EM: "em",
  I: "em",
  U: "u",
  S: "s",
  STRIKE: "s",
  DEL: "s",
  UL: "ul",
  OL: "ol",
  LI: "li",
  A: "a",
};

/** Dropped with all they hold, text included. */
const DROPPED = new Set([
  "SCRIPT",
  "STYLE",
  "IFRAME",
  "OBJECT",
  "EMBED",
  "TEMPLATE",
  "HEAD",
  "TITLE",
]);

const SAFE_HREF = /^(https?:|mailto:)/i;

function cleanInto(source: Node, target: Node, doc: Document): void {
  for (const child of Array.from(source.childNodes)) {
    if (child.nodeType === Node.TEXT_NODE) {
      target.appendChild(doc.createTextNode(child.textContent ?? ""));
      continue;
    }
    if (child.nodeType !== Node.ELEMENT_NODE) continue;
    const element = child as Element;
    if (DROPPED.has(element.tagName)) continue;
    const kept = KEPT[element.tagName];
    if (!kept) {
      cleanInto(element, target, doc);
      continue;
    }
    const copy = doc.createElement(kept);
    if (kept === "a") {
      const href = element.getAttribute("href")?.trim() ?? "";
      if (!SAFE_HREF.test(href)) {
        cleanInto(element, target, doc);
        continue;
      }
      copy.setAttribute("href", href);
      copy.setAttribute("target", "_blank");
      copy.setAttribute("rel", "noopener noreferrer nofollow");
    }
    if (kept !== "br") cleanInto(element, copy, doc);
    target.appendChild(copy);
  }
}

/** The HTML cut to the kept marks. */
export function sanitizeRichText(html: string): string {
  const doc = new DOMParser().parseFromString(
    `<body>${html}</body>`,
    "text/html",
  );
  const out = doc.createElement("div");
  cleanInto(doc.body, out, doc);
  return out.innerHTML;
}

/** No words in it: blank paragraphs, line breaks or nothing at all. */
export function isRichTextEmpty(html: string | null | undefined): boolean {
  if (!html) return true;
  const doc = new DOMParser().parseFromString(
    `<body>${html}</body>`,
    "text/html",
  );
  return (doc.body.textContent ?? "").trim() === "";
}

/** What an editor holds, as the API takes it: clean HTML, or `null` when
 *  there are no words in it. */
export function richTextValue(html: string): string | null {
  const clean = sanitizeRichText(html).trim();
  return isRichTextEmpty(clean) ? null : clean;
}
