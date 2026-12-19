import process from "node:process";
import { build } from "vite";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { createServer } from "node:http";
import { once } from "node:events";
import { spawn } from "node:child_process";

const chrome =
  process.env.CHROME_BIN ||
  (process.platform === "darwin"
    ? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"
    : "chromium");
const fields = process.argv.includes("--fields");
const root = fileURLToPath(new URL("../", import.meta.url));
const folder = await mkdtemp(join(tmpdir(), "pingo-table-"));
try {
  const built = await build({
    root,
    configFile: false,
    logLevel: "error",
    resolve: {
      alias: {
        "@pingo/shared-types": join(
          root,
          "../../packages/shared-types/src/index.ts",
        ),
        "@": join(root, "src"),
      },
      dedupe: ["react", "react-dom", "@chakra-ui/react", "@emotion/react"],
    },
    define: { "process.env.NODE_ENV": JSON.stringify("production") },
    esbuild: { jsx: "automatic" },
    build: {
      rollupOptions: {
        onwarn(warning, report) {
          if (warning.code !== "MODULE_LEVEL_DIRECTIVE") report(warning);
        },
      },
      write: false,
      lib: {
        entry: join(
          root,
          fields ? "scripts/field-sample.jsx" : "scripts/table-sample.jsx",
        ),
        formats: ["iife"],
        name: "sample",
      },
    },
  });
  const chunk = [built]
    .flat()[0]
    .output.find((item) => item.type === "chunk" && item.isEntry);
  for (const size of fields ? [390, 1280] : [10000, 100000]) {
    const measurement = Promise.withResolvers();
    const server = createServer((req, res) => {
      if (req.url === "/sample.js") {
        res.setHeader("Content-Type", "text/javascript");
        return res.end(chunk.code);
      }
      if (
        req.url === "/measurement" &&
        req.method === "POST" &&
        req.headers.origin === "http://127.0.0.1:" + server.address().port
      ) {
        let data = "";
        req.on("data", (part) => {
          data += part;
          if (data.length > 4096) req.destroy();
        });
        req.on("end", () => {
          res.end();
          measurement.resolve(data);
        });
        return;
      }
      res.setHeader(
        "Content-Security-Policy",
        "default-src 'self'; style-src 'self' 'unsafe-inline'",
      );
      res.setHeader("Content-Type", "text/html");
      res.end(
        '<!doctype html><meta charset="utf-8"><div id="root"></div><script src="/sample.js"></script>',
      );
    });
    server.listen(0, "127.0.0.1");
    await once(server, "listening");
    const url = "http://127.0.0.1:" + server.address().port + "/#" + size;
    const browser = spawn(
      chrome,
      [
        "--headless",
        "--disable-background-networking",
        "--no-first-run",
        "--user-data-dir=" + join(folder, "profile-" + size),
        "--js-flags=--expose-gc",
        "--enable-precise-memory-info",
        "--window-size=" + (fields ? size : 1280) + ",800",
        url,
      ],
      { stdio: "ignore" },
    );
    const timeout = setTimeout(
      () => measurement.reject(new Error("Measurement timed out")),
      15000,
    );
    browser.once("error", (e) => measurement.reject(e));
    try {
      const result = JSON.parse(await measurement.promise);
      console.log(result);
      if (!result.ok) process.exitCode = 1;
    } finally {
      clearTimeout(timeout);
      server.close();
      server.closeAllConnections();
      if (browser.pid && browser.exitCode === null && !browser.signalCode) {
        const closed = once(browser, "close");
        browser.kill();
        await closed;
      }
    }
  }
} finally {
  await rm(folder, { recursive: true, force: true, maxRetries: 3 });
}
