import express, {
  type Request,
  type RequestHandler,
  type Response,
} from "express";
import { container } from "tsyringe";
import { DI_TOKENS } from "@core/container/tokens";
import type { ILoggerProvider } from "@shared/provider/logger-provider.interface";

/** Meta never sends more than 3 MB. */
const MAX_BODY = "4mb";
/** Meta's bodies arrive in milliseconds. */
const READ_TIMEOUT_MS = 5000;
/** Bodies being read at once, which bounds the memory that strangers can use:
 *  nobody knows who is calling before the whole body is here. */
const MAX_READING = 32;
/** Of those, for one address: enough for a burst of Meta's, and one stranger
 *  cannot take every place. Several can, which only the proxy can stop. */
const MAX_READING_PER_IP = 16;
const SIGNATURE = /^sha256=[0-9a-f]{64}$/;

/** A wrong secret, or a proxy that drops the signature, refuses every call, and
 *  so does an attack: one line tells it as well as a thousand, and neither is
 *  worth a report for each. */
const WARN_EVERY_MS = 60_000;
const warnedAt = new Map<string, number>();

const META_HINT =
  "refused webhooks: is META_APP_SECRET right, and does the signature header arrive?";

/** 401 with no detail; `hint` (once a minute) says what to check. */
export function refuseWebhook(res: Response, hint = META_HINT): Response {
  if (Date.now() - (warnedAt.get(hint) ?? 0) > WARN_EVERY_MS) {
    warnedAt.set(hint, Date.now());
    container.resolve<ILoggerProvider>(DI_TOKENS.LoggerProvider).warn({}, hint);
  }
  return res.sendStatus(401);
}

const hasMetaSignature = (req: Request): boolean =>
  SIGNATURE.test(req.header("x-hub-signature-256") ?? "");

interface ReadWebhookBodyOptions {
  maxReading?: number;
  maxPerIp?: number;
  timeoutMs?: number;
  /** Largest body; Meta's by default. */
  limit?: string;
  /** Whether the request can be the sender's at all (its signature header);
   *  Meta's by default. */
  accepts?: (req: Request) => boolean;
  /** What a refusal's log line says to check. */
  hint?: string;
}

/**
 * Reads the raw bytes, which are what the sender (Meta by default) signed, for
 * a route that is open to everybody. It refuses at once what cannot be the
 * sender's, and answers without the error handler: refusing strangers is not
 * worth a report. When it is full, the sender gets a 503, and sends it again.
 */
export function readWebhookBody({
  maxReading = MAX_READING,
  maxPerIp = MAX_READING_PER_IP,
  timeoutMs = READ_TIMEOUT_MS,
  limit = MAX_BODY,
  accepts = hasMetaSignature,
  hint = META_HINT,
}: ReadWebhookBodyOptions = {}): RequestHandler {
  const read = express.raw({ type: () => true, limit });
  let reading = 0;
  const readingByIp = new Map<string, number>();

  return (req, res, next) => {
    if (!accepts(req)) {
      refuseWebhook(res, hint);
      return;
    }
    const ip = req.ip ?? "";
    const fromIp = readingByIp.get(ip) ?? 0;
    if (reading >= maxReading || fromIp >= maxPerIp) {
      res.sendStatus(503);
      return;
    }
    reading++;
    readingByIp.set(ip, fromIp + 1);
    let isOver = false;
    const finish = (): boolean => {
      if (isOver) return false;
      isOver = true;
      reading--;
      const left = readingByIp.get(ip)! - 1;
      if (left > 0) readingByIp.set(ip, left);
      else readingByIp.delete(ip);
      clearTimeout(timer);
      return true;
    };
    const timer = setTimeout(() => {
      if (finish()) req.destroy();
    }, timeoutMs);
    res.on("close", finish);

    read(req, res, (error?: unknown) => {
      if (!finish()) return;
      if (error === undefined) return next();
      const status = (error as { status?: unknown }).status;
      res.sendStatus(typeof status === "number" ? status : 400);
    });
  };
}
