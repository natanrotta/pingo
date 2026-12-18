import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import ts from "typescript";

const root = path.resolve("src/modules");
const sources = readdirSync(root, { recursive: true, encoding: "utf8" }).filter(
  (file) =>
    file.endsWith(".ts") &&
    !file.endsWith(".spec.ts") &&
    !file.includes("/test/"),
);
function inspect(file: string, text: string) {
  const errors: string[] = [];
  const dependencies: string[] = [];
  const tree = ts.createSourceFile(file, text, ts.ScriptTarget.Latest);
  function visit(node: ts.Node) {
    if (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) {
      const spec = node.moduleSpecifier;
      if (spec && ts.isStringLiteral(spec)) {
        const name = spec.text.startsWith(".")
          ? path.posix.join(path.posix.dirname(file), spec.text)
          : spec.text.replace(/^@modules\//, "");
        const clause = ts.isImportDeclaration(node)
          ? node.importClause
          : undefined;
        const typeOnly = ts.isExportDeclaration(node)
          ? node.isTypeOnly
          : clause?.isTypeOnly ||
            (!clause?.name &&
              clause?.namedBindings &&
              ts.isNamedImports(clause.namedBindings) &&
              clause.namedBindings.elements.length > 0 &&
              clause.namedBindings.elements.every((e) => e.isTypeOnly));
        if (
          file.includes("/domain/") &&
          (/\/(application|infrastructure)\//.test(name) ||
            /^(tsyringe|express|@core\/database|@generated\/prisma)/.test(name))
        )
          errors.push(name);
        if (
          file.includes("/application/") &&
          /\/infrastructure\/|^@core\/database|^@generated\/prisma/.test(name)
        )
          errors.push(name);
        if (!typeOnly) dependencies.push(name);
      }
    }
    if (
      ts.isPropertyAccessExpression(node) &&
      ["$queryRawUnsafe", "$executeRawUnsafe"].includes(node.name.text)
    )
      errors.push(node.name.text);
    ts.forEachChild(node, visit);
  }
  visit(tree);
  return { errors, dependencies };
}
describe("module boundaries", () => {
  it("rejects dependency inversions and unsafe raw queries", () => {
    expect(
      inspect(
        "x/domain/a.ts",
        'import {store} from "../infrastructure/b"; store.$queryRawUnsafe(sql)',
      ).errors,
    ).toHaveLength(2);
    expect(
      inspect("x/application/a.ts", 'import type {Item} from "../domain/b"'),
    ).toEqual({ errors: [], dependencies: [] });
  });
  it("keeps adapters outside the domain and application", () => {
    const violations = sources.flatMap((file) =>
      inspect(file, readFileSync(path.join(root, file), "utf8")).errors.map(
        (reason) => file + " -> " + reason,
      ),
    );
    expect(violations).toEqual([]);
  });
  it("has no runtime cycles in the contacts and deals pilot", () => {
    const graph = new Map<string, string[]>();
    for (const file of sources.filter((s) =>
      /^(contacts|pipeline)\//.test(s),
    )) {
      graph.set(
        file.slice(0, -3),
        inspect(file, readFileSync(path.join(root, file), "utf8")).dependencies,
      );
    }
    const seen = new Set<string>();
    function walk(name: string, ancestors: string[]) {
      if (ancestors.includes(name))
        throw new Error([...ancestors, name].join(" -> "));
      if (seen.has(name)) return;
      seen.add(name);
      for (const dep of graph.get(name) ?? [])
        walk(graph.has(dep) ? dep : dep + "/index", [...ancestors, name]);
    }
    for (const name of graph.keys()) walk(name, []);
  });
});
