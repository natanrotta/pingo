import { randomUUID } from "node:crypto";
import type { RequestHandler } from "express";
import { operationContext } from "../operation-context";
import { logger } from "./logger";

const resources = new Set([
  "auth",
  "contacts",
  "tags",
  "pipeline",
  "team",
  "platform",
  "chats",
  "devices",
  "media",
  "events",
  "email-marketing",
  "ai",
  "scheduled-messages",
  "account",
  "account-webhooks",
  "developer",
  "oauth",
  "instagram",
  "official",
]);
const channels = new Set(["whatsapp-official", "instagram", "millionsend"]);

// Only bounded labels. Never emit a path, user-supplied method or tool argument.
export function classifyOperation(path: string) {
  const [, root, first, second] = path.toLowerCase().split("/", 4);
  if (root === "oauth" || root === ".well-known")
    return { surface: "oauth", resource: "protocol" };
  if (root !== "api") return { surface: "other", resource: "other" };
  if (first === "hooks") return { surface: "channel", resource: "pipeline" };
  if (first === "webhooks")
    return {
      surface: "channel",
      resource: second && channels.has(second) ? second : "other",
    };
  if (first === "mcp") return { surface: "mcp", resource: "rpc" };
  const rest = first === "v1";
  const resource = rest ? second : first;
  return {
    surface: rest ? "rest" : "dashboard",
    resource: resource && resources.has(resource) ? resource : "other",
  };
}

// Express stores the registered pattern separately from the concrete URL.
export function routeTemplate(pattern: unknown): string {
  return typeof pattern === "string" &&
    /^\/[a-zA-Z0-9_:/.-]{0,127}$/.test(pattern)
    ? pattern
    : "other";
}

export const operationMetrics: RequestHandler = (req, res, next) => {
  const requestId = randomUUID();
  const labels = classifyOperation(req.path);
  const method = [
    "GET",
    "HEAD",
    "POST",
    "PUT",
    "PATCH",
    "DELETE",
    "OPTIONS",
  ].includes(req.method)
    ? req.method
    : "OTHER";
  const start = performance.now();
  res.setHeader("X-Request-Id", requestId);
  res.once("close", () => {
    logger.info(
      {
        requestId,
        ...labels,
        template: routeTemplate(req.route?.path),
        method,
        status: res.statusCode,
        outcome: res.writableFinished ? "finished" : "aborted",
        durationMs: Math.round(performance.now() - start),
      },
      "http operation",
    );
  });
  operationContext.run({ requestId }, next);
};
