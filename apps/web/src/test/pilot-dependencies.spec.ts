import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import ts from "typescript";
import { expect, it } from "vitest";

const root = path.resolve("src/modules");
const pilot = /^(contacts|pipeline)\//;

function imports(file: string) {
  const tree = ts.createSourceFile(
    file,
    readFileSync(path.join(root, file), "utf8"),
    ts.ScriptTarget.Latest,
  );
  const edges: { target: string; runtime: boolean }[] = [];
  for (const node of tree.statements) {
    if (!ts.isImportDeclaration(node) && !ts.isExportDeclaration(node))
      continue;
    const spec = node.moduleSpecifier;
    if (!spec || !ts.isStringLiteral(spec)) continue;
    const target = spec.text.startsWith(".")
      ? path.posix.join(path.posix.dirname(file), spec.text)
      : spec.text.replace(/^@\/modules\//, "");
    if (!/^(contacts|pipeline)(\/|$)/.test(target)) continue;
    const clause = ts.isImportDeclaration(node) ? node.importClause : undefined;
    const named = ts.isExportDeclaration(node)
      ? node.exportClause
      : clause?.namedBindings;
    const types =
      !clause?.name &&
      named &&
      (ts.isNamedExports(named) || ts.isNamedImports(named)) &&
      named.elements.length > 0 &&
      named.elements.every((item) => item.isTypeOnly);
    const typeOnly = ts.isExportDeclaration(node)
      ? node.isTypeOnly
      : clause?.isTypeOnly;
    edges.push({ target, runtime: !typeOnly && !types });
  }
  return edges;
}

it("keeps contacts and pipeline public across modules and acyclic at runtime", () => {
  const graph = new Map<string, string[]>();
  const violations: string[] = [];
  for (const file of readdirSync(root, { recursive: true, encoding: "utf8" })) {
    if (!/\.tsx?$/.test(file) || file.includes(".spec.")) continue;
    const edges = imports(file);
    for (const { target } of edges) {
      if (pilot.test(target) && file.split("/")[0] !== target.split("/")[0]) {
        violations.push(file + " -> " + target);
      }
    }
    if (pilot.test(file))
      graph.set(
        file.replace(/\.tsx?$/, ""),
        edges.filter((e) => e.runtime).map((e) => e.target),
      );
  }
  expect(violations).toEqual([]);
  const visited = new Set<string>();
  function walk(file: string, stack: string[]) {
    if (stack.includes(file)) throw new Error([...stack, file].join(" -> "));
    if (visited.has(file)) return;
    visited.add(file);
    for (const target of graph.get(file) ?? []) {
      walk(graph.has(target) ? target : target + "/index", [...stack, file]);
    }
  }
  for (const file of graph.keys()) walk(file, []);
});
