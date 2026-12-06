import {
  parse,
  parseFragment,
  serialize,
  type DefaultTreeAdapterMap,
} from "parse5";
import type {
  EmailTemplateHtmlRefusal,
  EmailTemplateHtmlRefusedDetails,
} from "@pingo/shared-types";
import { ValidationError } from "@shared/error";
import { ErrorCodes } from "@shared/error/error-codes";

type ParentNode = DefaultTreeAdapterMap["parentNode"];
type ChildNode = DefaultTreeAdapterMap["childNode"];
type Element = DefaultTreeAdapterMap["element"];
type TextNode = DefaultTreeAdapterMap["textNode"];
type CommentNode = DefaultTreeAdapterMap["commentNode"];

/** Removed with everything inside them: they run code, embed another page or
 *  take input. `svg` and `math` go too: their own parsing rules are where
 *  sanitizers get fooled, and e-mail clients barely show them. */
const DROPPED_ELEMENTS = new Set([
  "script",
  "iframe",
  "frame",
  "frameset",
  "object",
  "embed",
  "applet",
  "param",
  "form",
  "input",
  "button",
  "select",
  "textarea",
  "option",
  "base",
  "template",
  "portal",
  "noscript",
  "svg",
  "math",
  // Their content is raw text to a browser but markup to other parsers.
  "xmp",
  "plaintext",
  "noembed",
  "noframes",
  "listing",
]);

/** Deeper than any e-mail: refused before anything walks it. */
export const MAX_EMAIL_HTML_DEPTH = 256;

/** More elements than any e-mail: refused before it is parsed, since some
 *  shapes of tags cost the parser time out of proportion to their size. */
export const MAX_EMAIL_HTML_ELEMENTS = 20_000;

/** The cheap estimate of the depth, taken before parsing, stops at this. */
const MAX_ESTIMATED_DEPTH = MAX_EMAIL_HTML_DEPTH * 4;

/** Elements that never hold others, or that the next one of theirs closes:
 *  left out of the depth estimate. */
const NOT_NESTING = new Set([
  "area",
  "base",
  "br",
  "col",
  "embed",
  "hr",
  "img",
  "input",
  "link",
  "meta",
  "param",
  "source",
  "track",
  "wbr",
  "p",
  "li",
  "dt",
  "dd",
  "td",
  "th",
  "tr",
  "option",
  "optgroup",
  "thead",
  "tbody",
  "tfoot",
  "colgroup",
  "caption",
]);

/** A tag. Its body cannot hold `<`, so each match stops at the next one: the
 *  scan is linear, however many `<` come without a `>`. */
const TAG = /<(\/?)([a-zA-Z][a-zA-Z0-9-]*)([^<>]*)>/g;

/** Counts the tags and estimates how deep they go, without parsing. */
function precheck(html: string): void {
  let elements = 0;
  let depth = 0;
  for (const [, closing, rawName, rest] of html.matchAll(TAG)) {
    const selfClosing = (rest as string).endsWith("/");
    const name = (rawName as string).toLowerCase();
    if (closing) {
      if (!NOT_NESTING.has(name)) depth = Math.max(0, depth - 1);
      continue;
    }
    elements += 1;
    if (elements > MAX_EMAIL_HTML_ELEMENTS) {
      throw emailHtmlRefused("too_many_elements");
    }
    if (selfClosing || NOT_NESTING.has(name)) continue;
    depth += 1;
    if (depth > MAX_ESTIMATED_DEPTH) throw emailHtmlRefused("too_deep");
  }
}

export const emailHtmlRefused = (
  reason: EmailTemplateHtmlRefusal,
): ValidationError =>
  new ValidationError(
    "The template's HTML cannot be saved",
    { reason } satisfies EmailTemplateHtmlRefusedDetails,
    ErrorCodes.EMAIL_TEMPLATE_HTML_REFUSED,
  );

/** Attributes whose value the browser follows as a URL. */
const URL_ATTRIBUTES = new Set([
  "href",
  "src",
  "action",
  "formaction",
  "background",
  "poster",
  "cite",
  "longdesc",
  "lowsrc",
  "dynsrc",
  "data",
  "ping",
]);

/** Where an image may come inline (`data:image/*`). */
const IMAGE_ATTRIBUTES = new Set(["src", "background", "poster", "srcset"]);

const SAFE_SCHEMES = new Set(["http", "https", "mailto", "tel", "cid"]);

const DANGEROUS_CSS =
  /expression\s*\(|javascript\s*:|vbscript\s*:|-moz-binding|behavior\s*:/i;

/** A conditional comment Outlook reads (`<!--[if mso]>`) may hide markup;
 *  `/` and quotes end an attribute name as a blank does (`<img/onerror=`). */
const DANGEROUS_COMMENT =
  /<\s*\/?\s*(script|iframe|frame|object|embed|applet|form|svg|math|xmp|plaintext|noembed|noframes|listing|base)\b|javascript\s*:|vbscript\s*:|expression\s*\(|[\s/"'`]on[a-z]+\s*=/i;

/** A scheme that runs code or opens content, once blanks are out. */
const DANGEROUS_SCHEME = /javascript:|vbscript:|data:(?!image\/)/i;

/** `&#106;` and `&#x6a;` read as the characters they stand for. */
const decodeNumericEntities = (text: string): string =>
  text.replace(/&#(x[0-9a-f]+|[0-9]+);?/gi, (_match, code: string) => {
    const value =
      code[0] === "x" || code[0] === "X"
        ? Number.parseInt(code.slice(1), 16)
        : Number.parseInt(code, 10);
    return value > 0 && value <= 0x10ffff ? String.fromCodePoint(value) : "";
  });

/** What a conditional comment hides, read raw, with its entities decoded, and
 *  with its blanks out (`java&#9;script:`). */
function isDangerousComment(data: string): boolean {
  const decoded = decodeNumericEntities(data);
  return (
    DANGEROUS_COMMENT.test(data) ||
    DANGEROUS_COMMENT.test(decoded) ||
    DANGEROUS_SCHEME.test(decoded.replace(BLANKS, ""))
  );
}

/** `<!--[if mso]>` / `<![endif]-->` and their kin: the only comments kept. */
const CONDITIONAL_COMMENT = /^\s*\[if\b|^\s*<!\[endif\]\s*$|\[endif\]\s*$/i;

/** Browsers ignore control characters and blanks inside a scheme. */
// eslint-disable-next-line no-control-regex -- matching them is the point
const BLANKS = /[\u0000- \u007f-\u009f]/g;

function isSafeUrl(value: string, attribute: string): boolean {
  const compact = value.replace(BLANKS, "").toLowerCase();
  const scheme = /^([a-z][a-z0-9+.-]*):/.exec(compact)?.[1];
  // No scheme: a relative link or an anchor.
  if (!scheme) return true;
  if (scheme === "data") {
    return IMAGE_ATTRIBUTES.has(attribute) && compact.startsWith("data:image/");
  }
  return SAFE_SCHEMES.has(scheme);
}

/** CSS with its comments out and its escapes (`\73` = `s`) read. */
function readCss(css: string): string {
  return css
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/\\([0-9a-f]{1,6})\s?/gi, (_match, hex: string) => {
      const code = Number.parseInt(hex, 16);
      return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : "";
    })
    .replace(/\\(.)/g, "$1");
}

const isDangerousCss = (css: string): boolean =>
  DANGEROUS_CSS.test(readCss(css));

const attributeOf = (element: Element, name: string): string | undefined =>
  element.attrs.find((attr) => attr.name === name)?.value;

const textOf = (element: Element): string =>
  element.childNodes
    .map((child) =>
      child.nodeName === "#text" ? (child as TextNode).value : "",
    )
    .join("");

function isSafeAttribute(name: string, value: string): boolean {
  if (name.startsWith("on") || name === "srcdoc") return false;
  if (name === "style") return !isDangerousCss(value);
  if (name === "srcset") {
    return value
      .split(",")
      .every((candidate) =>
        isSafeUrl(candidate.trim().split(/\s+/)[0] ?? "", name),
      );
  }
  if (URL_ATTRIBUTES.has(name) || name.endsWith(":href")) {
    return isSafeUrl(value, name);
  }
  return true;
}

function keepsElement(element: Element): boolean {
  const tag = element.tagName.toLowerCase();
  if (DROPPED_ELEMENTS.has(tag)) return false;
  // `<meta http-equiv="refresh">` sends the reader somewhere else.
  if (tag === "meta" && attributeOf(element, "http-equiv") !== undefined) {
    return false;
  }
  if (tag === "link") {
    const rel = (attributeOf(element, "rel") ?? "").toLowerCase().trim();
    const href = attributeOf(element, "href") ?? "";
    if (rel !== "stylesheet" || !/^https?:\/\//i.test(href.trim())) {
      return false;
    }
  }
  if (tag === "style" && isDangerousCss(textOf(element))) return false;
  element.attrs = element.attrs.filter((attr) =>
    isSafeAttribute(attr.name.toLowerCase(), attr.value),
  );
  return true;
}

function keeps(node: ChildNode): boolean {
  if (node.nodeName === "#comment") {
    const data = (node as CommentNode).data;
    // A plain comment shows nowhere: it goes. A conditional one stays when
    // it hides nothing that runs.
    return CONDITIONAL_COMMENT.test(data) && !isDangerousComment(data);
  }
  if ("tagName" in node) return keepsElement(node);
  return true;
}

function clean(parent: ParentNode): void {
  parent.childNodes = parent.childNodes.filter(keeps);
  for (const child of parent.childNodes) {
    if ("childNodes" in child) clean(child);
  }
}

/** Walks without recursion: an absurd depth is a 422, never a stack overflow. */
function checkDepth(root: ParentNode): void {
  const stack: [ParentNode, number][] = [[root, 0]];
  while (stack.length > 0) {
    const [node, depth] = stack.pop() as [ParentNode, number];
    if (depth > MAX_EMAIL_HTML_DEPTH) throw emailHtmlRefused("too_deep");
    for (const child of node.childNodes) {
      // A `<template>`'s content is not walked: it is dropped whole.
      if ("childNodes" in child) stack.push([child, depth + 1]);
    }
  }
}

const IS_DOCUMENT = /<!doctype|<html[\s>]|<head[\s>]|<body[\s>]/i;

/**
 * E-mail HTML without what runs code: no `<script>`, `<iframe>`, `<object>`,
 * `<embed>` or `<form>` (nor the rest of `DROPPED_ELEMENTS`), no `on*`
 * attribute, no `javascript:` / `vbscript:` / `data:` URL (a `data:image/*`
 * stays in an image), no CSS `expression()`. Tables, inline styles, `<style>`
 * and conditional comments stay: e-mail clients need them. The HTML is parsed
 * the way a browser does (parse5), so what is checked is what would run. A
 * whole document stays a document; a piece stays a piece. Plain comments go;
 * conditional ones stay. Text such as `{{nome}}` is plain text: nothing fills
 * it. Throws `EMAIL_TEMPLATE_HTML_REFUSED` (422) for HTML nested deeper than
 * `MAX_EMAIL_HTML_DEPTH` or with more than `MAX_EMAIL_HTML_ELEMENTS` elements.
 */
export function sanitizeEmailHtml(html: string): string {
  precheck(html);
  const root: ParentNode = IS_DOCUMENT.test(html)
    ? parse(html)
    : parseFragment(html);
  checkDepth(root);
  clean(root);
  return serialize(root);
}
