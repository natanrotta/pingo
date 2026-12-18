// Run from the repository root. Router paths are relative to their mount.
import { globSync, readFileSync } from "node:fs";
import ts from "typescript";

const operations = [];
for (const file of globSync("apps/api/src/modules/**/*.routes.ts").sort()) {
  const source = ts.createSourceFile(
    file,
    readFileSync(file, "utf8"),
    ts.ScriptTarget.Latest,
  );
  const owner = file.split("/")[4];
  function visit(node) {
    if (
      ts.isCallExpression(node) &&
      ts.isPropertyAccessExpression(node.expression)
    ) {
      const method = node.expression.name.text.toUpperCase();
      const [path, ...handlers] = node.arguments;
      if (
        path &&
        /^(GET|POST|PATCH|PUT|DELETE|HEAD|OPTIONS|ALL)$/.test(method)
      ) {
        const contract = handlers.map((h) => h.getText(source)).join(" ");
        operations.push({
          owner,
          router: node.expression.expression.getText(source),
          method,
          template: ts.isStringLiteralLike(path) ? path.text : "dynamic",
          schemas: [...new Set(contract.match(/\b\w+Schema\b/g) ?? [])],
          middleware: [
            ...new Set(contract.match(/\b\w*(?:Limit|Limiter)\b/g) ?? []),
          ],
          declaration:
            file +
            ":" +
            (source.getLineAndCharacterOfPosition(node.getStart(source)).line +
              1),
        });
      }
    }
    ts.forEachChild(node, visit);
  }
  visit(source);
}
if (!operations.length) throw new Error("No route declarations found");
console.log(JSON.stringify(operations, null, 2));
