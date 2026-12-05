import ts from "typescript";

/**
 * Finds where the source uses the identity columns of `chat` (contacts,
 * Etapa 4b): who a person is (name, phone, photo, the channel's ids) is read
 * from the contact, and these columns only stay until 4c drops them. Read by
 * `chat-identity-reads.spec.ts`; the connector has its twin in Go.
 *
 * It looks at two things, and names the function each one is in:
 * - SQL (every template and string that reads like SQL): `alias.column` for
 *   an alias of `chat` (`FROM chat c`, `JOIN chat c`, `UPDATE chat c`, `chat`
 *   itself), and a bare column in a statement whose only table is `chat`.
 * - Prisma: the arguments of `x.chat.<method>(…)` and of a nested
 *   `chat: { select | where | include | omit }` (the constants and functions
 *   of the same file that they spread are followed), without going into the
 *   relations (`contact`, `device`, `messages`); a `find*` without `select`,
 *   or `chat: true` in a select, reads every column and counts as `*`.
 */
export const IDENTITY_COLUMNS = [
  "phone",
  "bsuid",
  "igsid",
  "username",
  "name",
  "avatar_key",
  "avatar_checked_at",
] as const;
export type IdentityColumn = (typeof IDENTITY_COLUMNS)[number] | "*";

export interface IdentityUse {
  /** The function, `Class.method` or top-level name that holds it. */
  owner: string;
  column: IdentityColumn;
  kind: "sql" | "prisma";
  line: number;
}

const COLUMNS = new Set<string>(IDENTITY_COLUMNS);
const RELATIONS = new Set(["contact", "device", "messages", "_count"]);
const FIND = /^find(First|Unique|Many)(OrThrow)?$/;
const SQL_WORD = /\b(SELECT|UPDATE|INSERT|DELETE|FROM|WHERE|JOIN|SET|AND|OR)\b/;
const NOT_AN_ALIAS = new Set([
  "where",
  "set",
  "join",
  "left",
  "inner",
  "on",
  "order",
  "group",
  "limit",
  "using",
  "for",
  "returning",
  "values",
  "select",
  "default",
  "and",
  "or",
]);
const TABLE =
  /\b(?:FROM|JOIN|UPDATE|INTO)\s+"?([a-z_][a-z0-9_]*)"?(?:\s+(?:AS\s+)?([a-z_][a-z0-9_]*))?/gi;

function ownerOf(node: ts.Node): string {
  for (let at: ts.Node | undefined = node; at; at = at.parent) {
    if (
      (ts.isMethodDeclaration(at) || ts.isPropertyDeclaration(at)) &&
      at.name
    ) {
      const holder = at.parent;
      const owner =
        ts.isClassDeclaration(holder) && holder.name ? holder.name.text : "";
      return `${owner}.${at.name.getText()}`;
    }
    if (ts.isFunctionDeclaration(at) && at.name) return at.name.text;
    if (
      ts.isVariableDeclaration(at) &&
      ts.isVariableStatement(at.parent.parent) &&
      ts.isSourceFile(at.parent.parent.parent)
    ) {
      return at.name.getText();
    }
  }
  return "<module>";
}

/** A template's text, its substitutions as `$`. */
function textOf(node: ts.Node): string | null {
  if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) {
    return node.text;
  }
  if (ts.isTemplateExpression(node)) {
    return [
      node.head.text,
      ...node.templateSpans.map((span) => span.literal.text),
    ].join(" $ ");
  }
  return null;
}

/** The tables a statement names, by alias (a table is its own alias). */
function tablesOf(sql: string): Map<string, string> {
  const tables = new Map<string, string>();
  for (const [, table, alias] of sql.matchAll(TABLE)) {
    const name = table!.toLowerCase();
    // `ON CONFLICT … DO UPDATE SET`: no table.
    if (NOT_AN_ALIAS.has(name)) continue;
    tables.set(name, name);
    if (alias && !NOT_AN_ALIAS.has(alias.toLowerCase())) {
      tables.set(alias, name);
    }
  }
  return tables;
}

const withoutQuotes = (sql: string): string => sql.replace(/'[^']*'/g, "''");

export function findChatIdentityUses(source: string): IdentityUse[] {
  const file = ts.createSourceFile(
    "scanned.ts",
    source,
    ts.ScriptTarget.ES2022,
    true,
  );
  const uses: IdentityUse[] = [];
  const add = (node: ts.Node, column: IdentityColumn, kind: "sql" | "prisma") =>
    uses.push({
      owner: ownerOf(node),
      column,
      kind,
      line: file.getLineAndCharacterOfPosition(node.getStart()).line + 1,
    });

  // ---- SQL ----
  const statements: { node: ts.Node; sql: string }[] = [];
  const collect = (node: ts.Node): void => {
    const text = textOf(node);
    if (text !== null && SQL_WORD.test(text)) {
      statements.push({ node, sql: withoutQuotes(text) });
    }
    // The pieces of a template are read with it.
    if (!ts.isTemplateExpression(node)) ts.forEachChild(node, collect);
    else node.templateSpans.forEach((span) => collect(span.expression));
  };
  collect(file);
  // A fragment (`Prisma.sql\`AND c.name …\``) names the alias another
  // statement of the file gave.
  const fileAliases = new Set(["chat"]);
  for (const { sql } of statements) {
    for (const [alias, table] of tablesOf(sql)) {
      if (table === "chat") fileAliases.add(alias);
    }
  }
  for (const { node, sql } of statements) {
    const tables = tablesOf(sql);
    const aliases = [...fileAliases].filter(
      (alias) => (tables.get(alias) ?? "chat") === "chat",
    );
    const found = new Set<IdentityColumn>();
    for (const [, alias, column] of sql.matchAll(
      /\b([a-z_][a-z0-9_]*)\."?([a-z_][a-z0-9_]*)"?/gi,
    )) {
      if (aliases.includes(alias!) && COLUMNS.has(column!)) {
        found.add(column as IdentityColumn);
      }
    }
    const onlyChat =
      tables.size > 0 && [...tables.values()].every((t) => t === "chat");
    if (onlyChat) {
      for (const [, column] of sql.matchAll(
        /(?<![.\w"])"?([a-z_][a-z0-9_]*)"?(?![\w(])/g,
      )) {
        if (COLUMNS.has(column!)) found.add(column as IdentityColumn);
      }
    }
    for (const column of found) add(node, column, "sql");
  }

  // ---- Prisma ----
  const declarations = new Map<string, ts.Node>();
  const declare = (node: ts.Node): void => {
    if (ts.isVariableDeclaration(node) && ts.isIdentifier(node.name)) {
      if (node.initializer) declarations.set(node.name.text, node.initializer);
    } else if (ts.isFunctionDeclaration(node) && node.name && node.body) {
      declarations.set(node.name.text, node.body);
    }
    ts.forEachChild(node, declare);
  };
  declare(file);

  /** The object literals an expression stands for, in this file. */
  const objectsOf = (
    expression: ts.Node,
    seen = new Set<ts.Node>(),
  ): ts.ObjectLiteralExpression[] => {
    if (seen.has(expression)) return [];
    seen.add(expression);
    let node: ts.Node = expression;
    while (
      ts.isParenthesizedExpression(node) ||
      ts.isAsExpression(node) ||
      ts.isSatisfiesExpression(node)
    ) {
      node = node.expression;
    }
    if (ts.isObjectLiteralExpression(node)) return [node];
    if (ts.isConditionalExpression(node)) {
      return [
        ...objectsOf(node.whenTrue, seen),
        ...objectsOf(node.whenFalse, seen),
      ];
    }
    if (ts.isIdentifier(node) || ts.isCallExpression(node)) {
      const name = ts.isIdentifier(node)
        ? node.text
        : ts.isIdentifier(node.expression)
          ? node.expression.text
          : null;
      const declared = name ? declarations.get(name) : undefined;
      if (!declared) return [];
      if (ts.isBlock(declared)) {
        const returned: ts.ObjectLiteralExpression[] = [];
        const visit = (inner: ts.Node): void => {
          if (ts.isReturnStatement(inner) && inner.expression) {
            returned.push(...objectsOf(inner.expression, seen));
          }
          if (!ts.isFunctionLike(inner)) ts.forEachChild(inner, visit);
        };
        ts.forEachChild(declared, visit);
        return returned;
      }
      return objectsOf(declared, seen);
    }
    return [];
  };

  /** The properties of an argument, its spreads followed. */
  const propertiesOf = (expression: ts.Node): ts.ObjectLiteralElement[] =>
    objectsOf(expression).flatMap((object) =>
      object.properties.flatMap((property) =>
        ts.isSpreadAssignment(property)
          ? propertiesOf(property.expression)
          : [property],
      ),
    );
  const keyOf = (property: ts.ObjectLiteralElement): string | null =>
    property.name &&
    (ts.isIdentifier(property.name) || ts.isStringLiteral(property.name))
      ? property.name.text
      : null;

  /** The chat columns an argument of a chat query names. */
  const scanChatArgs = (expression: ts.Node, at: ts.Node): void => {
    for (const property of propertiesOf(expression)) {
      const key = keyOf(property);
      if (key === null || key === "omit" || RELATIONS.has(key)) continue;
      const compound = /^device_id_(bsuid|igsid)$/.exec(key);
      if (COLUMNS.has(key) || compound) {
        add(property, (compound?.[1] ?? key) as IdentityColumn, "prisma");
        continue;
      }
      if (ts.isPropertyAssignment(property)) {
        const value = property.initializer;
        if (ts.isArrayLiteralExpression(value)) {
          value.elements.forEach((element) => scanChatArgs(element, at));
        } else {
          scanChatArgs(value, at);
        }
      }
    }
  };
  const hasKey = (expression: ts.Node, key: string): boolean =>
    propertiesOf(expression).some((property) => keyOf(property) === key);

  const visitCalls = (node: ts.Node): void => {
    if (
      ts.isCallExpression(node) &&
      ts.isPropertyAccessExpression(node.expression) &&
      ts.isPropertyAccessExpression(node.expression.expression) &&
      node.expression.expression.name.text === "chat"
    ) {
      const method = node.expression.name.text;
      const [args] = node.arguments;
      if (args) scanChatArgs(args, node);
      if (FIND.test(method) && (!args || !hasKey(args, "select"))) {
        add(node, "*", "prisma");
      }
    }
    // A fragment of a chat query kept apart (`… satisfies Prisma.chatSelect`).
    if (
      ts.isSatisfiesExpression(node) &&
      /^Prisma\.chat[A-Z]/.test(node.type.getText())
    ) {
      scanChatArgs(node.expression, node);
    }
    // A chat read through another model: `chat: { select: … }`, `chat: true`.
    if (
      ts.isPropertyAssignment(node) &&
      keyOf(node) === "chat" &&
      ts.isObjectLiteralExpression(node.parent)
    ) {
      const value = node.initializer;
      if (value.kind === ts.SyntaxKind.TrueKeyword) {
        add(node, "*", "prisma");
      } else if (
        ts.isObjectLiteralExpression(value) &&
        ["select", "include", "where", "omit"].some((key) => hasKey(value, key))
      ) {
        scanChatArgs(value, node);
        if (hasKey(value, "include")) add(node, "*", "prisma");
      }
    }
    ts.forEachChild(node, visitCalls);
  };
  visitCalls(file);

  return uses;
}
