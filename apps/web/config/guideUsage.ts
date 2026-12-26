import { readdir, readFile } from "node:fs/promises";
import { join, sep } from "node:path";
import { fileURLToPath } from "node:url";

const id = "virtual:pingo-guide-usage";
const src = fileURLToPath(new URL("../src/", import.meta.url));

// Only requested by the usage tab. Send the index, never application sources.
export function guideUsage() {
  return {
    name: "pingo:guide-usage",
    apply: "serve" as const,
    resolveId(source: string) {
      if (source === id) return "\0" + id;
    },
    async load(this: { addWatchFile: (file: string) => void }, source: string) {
      if (source !== "\0" + id) return;
      const index = new Map<string, Set<string>>();
      for (const folder of ["app", "modules"]) {
        const root = join(src, folder);
        const paths = (await readdir(root, { recursive: true })).filter(
          (path) =>
            /\.tsx?$/.test(path) &&
            !/\.(spec|catalog)\.tsx?$/.test(path) &&
            !path.startsWith("development" + sep),
        );
        for (let i = 0; i < paths.length; i += 32) {
          await Promise.all(
            paths.slice(i, i + 32).map(async (path) => {
              const file = join(root, path);
              this.addWatchFile(file);
              const code = await readFile(file, "utf8");
              const moduleName = folder === "app" ? "app" : path.split(sep)[0];
              for (const match of code.matchAll(
                /^\s*import\s*\{([^}]*)\}\s*from\s*["']((?:@\/|(?:\.\.\/)+)shared\/components\/[^"']+|@chakra-ui\/react)["']/gm,
              )) {
                const names = match[2].endsWith("/icons")
                  ? ["icons"]
                  : match[1]
                      .split(",")
                      .map((item) => item.trim().split(/\s+as\s+/)[0]);
                for (const name of names) {
                  if (!/^[A-Z]\w*$/.test(name) && name !== "icons") continue;
                  if (!index.has(name)) index.set(name, new Set());
                  index.get(name)!.add(moduleName);
                }
              }
            }),
          );
        }
      }
      const usage = Object.fromEntries(
        [...index].map(([name, modules]) => [name, [...modules].sort()]),
      );
      return "export default " + JSON.stringify(usage);
    },
  };
}
