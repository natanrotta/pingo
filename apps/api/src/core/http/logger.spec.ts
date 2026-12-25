import { vi } from "vitest";
import pino from "pino";
import { DEVICE_WEBHOOK_HOOKS } from "@pingo/shared-types";

vi.mock("../config", () => ({
  env: { LOG_LEVEL: "info", NODE_ENV: "test" },
}));

import {
  keepBodyOutOfLogs,
  loggableBody,
  redactPaths,
  pathOnly,
} from "./logger";

describe("logger redact paths", () => {
  it("mirrors every sensitive path under both req.* and request.*", () => {
    // The customProps block emits the request under `request.*`; without the
    // mirror, fast-redact (exact-path) would miss them. This is the SEC-C7 leak.
    for (const path of [
      "req.headers.authorization",
      "request.headers.authorization",
      "req.headers.cookie",
      "request.headers.cookie",
      'req.headers["x-csrf-token"]',
      'request.headers["x-csrf-token"]',
      "req.body.summary",
      "request.body.summary",
      "req.body.transcription",
      "request.body.transcription",
      "req.body.fieldValues",
      "request.body.fieldValues",
      "req.body.password",
      "request.body.password",
      "req.body.access_token",
      "request.body.access_token",
      // Who a message goes to, its content, and the arguments of an MCP call.
      "request.body.phone",
      "request.body.chatJid",
      "request.body.text",
      "request.body.image",
      "request.body.query",
      "request.body.search",
      "request.body.params",
      "request.body.onReceiveSecret",
      "request.body.onWaitingSecret",
      "request.body.onWaiting",
      "request.body.onReceive",
      "request.body.onComment",
      "req.body.onComment",
      "request.body.onMention",
      "req.body.onMention",
      // MillionSend's webhook: its signature and the secret that signs it.
      'req.headers["webhook-signature"]',
      'request.headers["svix-signature"]',
      "request.body.signing_secret",
      "request.body.signingSecret",
    ]) {
      expect(redactPaths).toContain(path);
    }
  });

  it.each([...DEVICE_WEBHOOK_HOOKS, "url"])("redacts the URL of %s", (hook) => {
    expect(redactPaths).toContain(`req.body.${hook}`);
    expect(redactPaths).toContain(`request.body.${hook}`);
  });

  it("functionally redacts credentials + PHI in a customProps-shaped record", () => {
    let line = "";
    const sink = pino(
      { redact: { paths: redactPaths, censor: "[REDACTED]" } },
      { write: (s: string) => (line = s) },
    );

    sink.warn({
      request: {
        method: "POST",
        url: "/patients",
        headers: {
          authorization: "Bearer super-secret-jwt",
          cookie: "pingo_rt=abc",
        },
        body: {
          summary: "patient PHI summary",
          transcription: "clinical text",
          password: "p@ss",
        },
      },
    });

    const parsed = JSON.parse(line);
    expect(parsed.request.headers.authorization).toBe("[REDACTED]");
    expect(parsed.request.headers.cookie).toBe("[REDACTED]");
    expect(parsed.request.body.summary).toBe("[REDACTED]");
    expect(parsed.request.body.transcription).toBe("[REDACTED]");
    expect(parsed.request.body.password).toBe("[REDACTED]");
    expect(line).not.toContain("super-secret-jwt");
    expect(line).not.toContain("patient PHI summary");
    expect(line).not.toContain("clinical text");
  });
});

describe("e-mail marketing bodies", () => {
  const logRejected = (body: Record<string, unknown>) => {
    let line = "";
    const sink = pino(
      { redact: { paths: redactPaths, censor: "[REDACTED]" } },
      { write: (s: string) => (line = s) },
    );
    sink.warn({ request: { method: "PUT", url: "/x", headers: {}, body } });
    return line;
  };

  it("never logs the answers of custom fields, nor their default values", () => {
    const line = logRejected({
      customFields: { templateIds: [], values: { f1: "111.222.333-44" } },
      values: { f1: "555.666.777-88" },
      fields: [{ label: "CPF", defaultValue: "999.000.111-22" }],
    });
    expect(line).not.toMatch(/111\.222|555\.666|999\.000/);
  });

  it("never logs the MillionSend key or the sender of a refused connection", () => {
    const line = logRejected({
      apiKey: "ms_live_supersecret",
      fromName: "Cuidda",
      fromEmail: "oi@cuidda.digital",
      replyTo: "ana@cuidda.digital",
    });
    const body = JSON.parse(line).request.body;
    expect(body).toMatchObject({
      apiKey: "[REDACTED]",
      fromEmail: "[REDACTED]",
      replyTo: "[REDACTED]",
    });
    expect(line).not.toContain("ms_live_supersecret");
    expect(line).not.toContain("cuidda.digital");
  });

  it("never logs an agent's callback URL, the approval words or what the agent wrote", () => {
    for (const field of [
      "responseWebhookUrl",
      "yesWord",
      "noWord",
      "reason",
      "body",
    ]) {
      expect(redactPaths).toContain(`req.body.${field}`);
      expect(redactPaths).toContain(`request.body.${field}`);
    }
  });

  it("never logs the content of a refused template", () => {
    const line = logRejected({
      name: "Promo",
      subject: "Oi Ana",
      html: "<p>conteúdo do cliente</p>",
    });
    for (const text of ["Oi Ana", "conteúdo do cliente"]) {
      expect(line).not.toContain(text);
    }
    for (const field of ["apiKey", "fromEmail", "replyTo", "html", "subject"]) {
      expect(redactPaths).toContain(`req.body.${field}`);
      expect(redactPaths).toContain(`request.body.${field}`);
    }
  });
});

describe("pathOnly", () => {
  it("strips the query string (PHI/token) from a URL", () => {
    expect(pathOnly("/patients?search=Jo%C3%A3o+Silva")).toBe("/patients");
    expect(pathOnly("/imports/stream?access_token=secret")).toBe(
      "/imports/stream",
    );
  });

  it("returns the path unchanged when there is no query", () => {
    expect(pathOnly("/health")).toBe("/health");
  });

  it("handles undefined", () => {
    expect(pathOnly(undefined)).toBeUndefined();
  });

  it("never logs the token of an unsubscribe link", () => {
    expect(pathOnly("/api/email/unsubscribe/v1.r-1.c2lnbmF0dXJl")).toBe(
      "/api/email/unsubscribe/[REDACTED]",
    );
  });
});

describe("loggableBody", () => {
  it("logs only the size of a raw body, never its bytes", () => {
    const raw = Buffer.from('{"from":"5511999990000","text":"segredo"}');
    const logged = loggableBody(raw);
    expect(logged).toEqual({ bytes: raw.length });
    expect(JSON.stringify(logged)).not.toContain("segredo");
  });

  it("leaves a parsed body to the redact paths", () => {
    const body = { name: "Loja" };
    expect(loggableBody(body)).toBe(body);
    expect(loggableBody(undefined)).toBeUndefined();
  });

  it("logs nothing of a body marked private (a webhook's JSON of any shape)", () => {
    const req = {};
    const body = { lead: { telefone: "5548991023381" } };
    expect(loggableBody(body, req)).toBe(body);
    keepBodyOutOfLogs(req);
    expect(loggableBody(body, req)).toBe("[REDACTED]");
    expect(loggableBody(body, {})).toBe(body);
  });

  it("redacts the JSON a webhook's owner simulates", () => {
    expect(redactPaths).toContain("request.body.payload");
  });
});
