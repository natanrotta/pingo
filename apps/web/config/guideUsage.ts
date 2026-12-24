import { readdir, readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { join, sep } from "node:path";
import { sharedImports } from "./sharedImports";

const root = fileURLToPath(new URL("../src/modules/", import.meta.url));
const moduleId = "virtual:pingo-guide-usage";

// Vite caches this module. Only an open usage tab needs the index, never the source files.
export function guideUsage() {
  return {
    name: "pingo:guide-usage",
    apply: "serve" as const,
    resolveId(id: string) {
      if (id === moduleId) return "\0" + moduleId;
    },
    async load(this: { addWatchFile: (path: string) => void }, id: string) {
      if (id !== "\0" + moduleId) return;
      const index = new Map<string, Set<string>>();
      const paths = (await readdir(root, { recursive: true })).filter(
        (path) =>
          /\.tsx?$/.test(path) &&
          !/\.(spec|catalog)\.tsx?$/.test(path) &&
          !path.startsWith("development" + sep),
      );
      for (let start = 0; start < paths.length; start += 32) {
        await Promise.all(
          paths.slice(start, start + 32).map(async (path) => {
            const file = join(root, path);
            this.addWatchFile(file);
            const source = await readFile(file, "utf8");
            for (const name of sharedImports(source)) {
              if (!index.has(name)) index.set(name, new Set());
              index.get(name)!.add(path.split(sep)[0]);
            }
          }),
        );
      }
      const data = Object.fromEntries(
        [...index].map(([name, modules]) => [name, [...modules].sort()]),
      );
      return "export default " + JSON.stringify(data);
    },
  };
}
