/**
 * Minimal authenticated REST client for E2E tests.
 *
 * Pingo scope: single-user auth only. This client signs in the seeded
 * demo user against the surviving API (`/auth/sign-in`, `/auth/me`) and caches
 * the session so `global.setup.ts` can seed the browser context with both
 * halves of the CSRF double-submit guard.
 *
 * Extend this file as you add modules: drop a typed helper below the
 * `apiClient` export (one HTTP call per function) and reuse `request()` for the
 * CSRF/auth plumbing.
 *
 * Auth strategy:
 *   1. Try the private session cache (persisted under e2e/.auth with --keep). If the
 *      JWT's `exp` claim is in the future AND the token is still live, reuse it.
 *      (Avoids hammering the auth-rate-limited /sign-in endpoint.)
 *   2. Otherwise POST /auth/sign-in → mail code → /auth/sign-in/verify → session JWT + csrfToken (the server also
 *      sets the httpOnly access cookie). Single-user: no account selection step.
 *   3. Cache `{ token, csrfToken }` for the remaining Playwright workers.
 *   4. Every unsafe call sends both halves of the CSRF double-submit cookie
 *      guard (Cookie: pingo_csrf=<x> + X-CSRF-Token: <x>).
 */

import { readFileSync, writeFileSync, mkdirSync, existsSync, unlinkSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { dirname, join } from "node:path";
import { CSRF_TOKEN_COOKIE, DEMO_USER } from "./constants";

// Defaults to the isolated E2E API from `yarn e2e` (root) on :3334.
// Override with `E2E_API_URL=...` to point at staging or any other API.
const API_BASE_URL = process.env.E2E_API_URL ?? "http://localhost:3334/api";

type ApiEnvelope<T> =
  | { ok: true; data: T }
  | { ok: false; error: { message: string; code?: string } };

type SignInData = { user: ApiUser; token: string; csrfToken: string };

export type ApiUser = {
  id: string;
  name: string;
  email: string;
  emailVerified?: boolean;
  language?: string;
};

interface SessionState {
  token: string;
  csrfToken: string;
}

const SESSION_CACHE_PATH = process.env.E2E_API_SESSION_PATH ?? "e2e/.auth/api-session.json";

let cachedSession: SessionState | null = null;

function decodeJwtExp(token: string): number | null {
  try {
    const [, payload] = token.split(".");
    if (!payload) return null;
    const decoded = JSON.parse(Buffer.from(payload, "base64url").toString());
    return typeof decoded.exp === "number" ? decoded.exp : null;
  } catch {
    return null;
  }
}

function loadSessionFromDisk(): SessionState | null {
  if (!existsSync(SESSION_CACHE_PATH)) return null;
  try {
    const raw = JSON.parse(readFileSync(SESSION_CACHE_PATH, "utf8")) as SessionState;
    const exp = decodeJwtExp(raw.token);
    // 5-minute safety margin so we don't reuse a token that expires mid-test
    if (exp && exp > Math.floor(Date.now() / 1000) + 300) {
      return raw;
    }
  } catch {
    // Corrupt file — fall through to fresh sign-in
  }
  return null;
}

/**
 * Probes `/auth/me` to confirm the cached token is still valid against the
 * *current* database. JWTs survive a `prisma migrate reset` (the signature
 * stays valid) but the `userId` claim now points at a row that no longer
 * exists, so /auth/me returns 401 and the browser redirects to /sign-in —
 * leaving the entire setup looking like it worked but the suite breaks
 * downstream. This call is the canary that catches it before storage state
 * is saved.
 */
async function isTokenLive(token: string): Promise<boolean> {
  try {
    const res = await fetch(`${API_BASE_URL}/auth/me`, {
      method: "GET",
      headers: { Authorization: `Bearer ${token}` },
    });
    return res.ok;
  } catch {
    return false;
  }
}

function saveSessionToDisk(session: SessionState): void {
  mkdirSync(dirname(SESSION_CACHE_PATH), { recursive: true });
  writeFileSync(SESSION_CACHE_PATH, JSON.stringify(session), { mode: 0o600 });
}

/** The API writes synchronously before acknowledging the login challenge. */
function localInbox(): string {
  const dir = process.env.E2E_MAIL_DIR;
  if (!dir || !["localhost", "127.0.0.1", "[::1]"].includes(new URL(API_BASE_URL).hostname)) {
    throw new Error("Use the isolated Playwright runner to receive the login code");
  }
  return dir;
}

export function readLoginCode(email: string = DEMO_USER.email): string {
  if (!/^(?:demo|e2e\+[a-z0-9-]+)@example\.com$/.test(email)) {
    throw new Error("Expected a test mailbox address");
  }
  const path = join(localInbox(), email);
  const code = readFileSync(path, "utf8");
  unlinkSync(path);
  if (!/^[0-9]{6}$/.test(code)) throw new Error("Unexpected login email");
  return code;
}

/** The startup session already used the seed account's challenge. Give the UI
 * login a new account so the real one-minute cooldown still applies. */
export async function createLoginUser() {
  localInbox();
  const user = { email: `e2e+login-${randomUUID()}@example.com`, password: DEMO_USER.password };
  const response = await fetch(`${API_BASE_URL}/auth/sign-up`, {
    method: "POST",
    redirect: "error",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ name: "E2E Login", ...user }),
  });
  if (response.status !== 201) throw new Error(`Test registration failed (${response.status})`);
  const result = (await response.json()) as ApiEnvelope<{ token: string; csrfToken: string }>;
  if (!result.ok) throw new Error("Missing test registration");
  const { token, csrfToken } = result.data;
  const headers = {
    "Content-Type": "application/json",
    Authorization: `Bearer ${token}`,
    Cookie: `${CSRF_TOKEN_COOKIE}=${csrfToken}`,
    "X-CSRF-Token": csrfToken,
  };
  for (const step of ["send", "verify"]) {
    const check = await fetch(`${API_BASE_URL}/auth/email-verification/${step}`, {
      method: "POST",
      redirect: "error",
      headers,
      body: JSON.stringify(step === "send" ? {} : { pin: readLoginCode(user.email) }),
    });
    await check.body?.cancel();
    if (!check.ok) throw new Error(`Test verification ${step} failed (${check.status})`);
  }
  return user;
}

async function signIn(): Promise<SessionState> {
  if (cachedSession) return cachedSession;

  // Try disk cache first — survives `rm -rf node_modules`, persists across
  // Playwright runs, keeps us under the auth rate-limit budget. Invalidated
  // when the token expires (handled in load) or references a userId that no
  // longer exists (detected via /auth/me → 401).
  const fromDisk = loadSessionFromDisk();
  if (fromDisk && (await isTokenLive(fromDisk.token))) {
    cachedSession = fromDisk;
    return cachedSession;
  }

  const signInRes = await fetch(`${API_BASE_URL}/auth/sign-in`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(DEMO_USER),
  });
  if (!signInRes.ok) {
    throw new Error(
      `[e2e/api-client] sign-in failed (${signInRes.status}). ` +
        `Is the API up on ${API_BASE_URL}? Is the seed account ${DEMO_USER.email} present? ` +
        `Run: cd apps/api && yarn seed`
    );
  }
  const challenge = (await signInRes.json()) as ApiEnvelope<{ challengeId: string }>;
  if (!challenge.ok || !challenge.data.challengeId || signInRes.status !== 202) {
    throw new Error("Expected a login challenge for the seed user");
  }
  const verified = await fetch(`${API_BASE_URL}/auth/sign-in/verify`, {
    method: "POST",
    redirect: "error",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ challengeId: challenge.data.challengeId, code: readLoginCode() }),
  });
  const envelope = (await verified.json()) as ApiEnvelope<SignInData>;
  if (!envelope.ok) {
    throw new Error(`[e2e/api-client] sign-in error: ${envelope.error.message}`);
  }

  cachedSession = { token: envelope.data.token, csrfToken: envelope.data.csrfToken };
  saveSessionToDisk(cachedSession);
  return cachedSession;
}

async function request<T>(method: string, path: string, body?: unknown): Promise<T> {
  const session = await signIn();
  const isUnsafe = method !== "GET" && method !== "HEAD" && method !== "OPTIONS";
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    Authorization: `Bearer ${session.token}`,
  };
  if (isUnsafe) {
    headers["X-CSRF-Token"] = session.csrfToken;
    headers["Cookie"] = `${CSRF_TOKEN_COOKIE}=${session.csrfToken}`;
  }

  const res = await fetch(`${API_BASE_URL}${path}`, {
    method,
    headers,
    body: body == null ? undefined : JSON.stringify(body),
  });

  if (res.status === 204) {
    return undefined as T;
  }

  const envelope = (await res.json()) as ApiEnvelope<T>;
  if (!envelope.ok) {
    throw new Error(`[e2e/api-client] ${method} ${path} failed: ${envelope.error.message}`);
  }
  return envelope.data;
}

export const apiClient = {
  signIn: async () => (await signIn()).token,
  /** Returns the full authenticated session (token + csrfToken). Used by
   *  `global.setup.ts` to seed the browser context with both halves of the
   *  CSRF double-submit guard so UI-driven unsafe requests pass middleware. */
  getSession: () => signIn(),
  /** The authenticated demo user (`GET /auth/me`). */
  getMe: () => request<ApiUser>("GET", "/auth/me"),
  get: <T>(path: string) => request<T>("GET", path),
  post: <T>(path: string, body?: unknown) => request<T>("POST", path, body),
  put: <T>(path: string, body?: unknown) => request<T>("PUT", path, body),
  patch: <T>(path: string, body?: unknown) => request<T>("PATCH", path, body),
  delete: <T = void>(path: string, body?: unknown) => request<T>("DELETE", path, body),
};

// ── Domain helpers ─────────────────────────────────────────────────────────
//
// Add a typed helper here when a module ships its first spec that needs
// API-driven setup. Keep helpers thin — one HTTP call per function.

/** Mirrors `DeviceResponseDTO` (`packages/shared-types/src/devices.ts`) —
 *  redeclared locally rather than imported so this fixture file stays
 *  decoupled from the app source (same spirit as `ApiUser` above). */
export interface DeviceApiResource {
  id: string;
  type: "WHATSAPP" | "WHATSAPP_OFFICIAL";
  name: string;
  identifier: string | null;
  status: string;
}

/** `POST /devices` 201 — the only response that ever carries the one-time
 *  `webhookSecret`. */
export interface CreatedDeviceApiResource {
  id: string;
  webhookSecret: string;
}

/** Devices module — mirrors `POST/GET/DELETE /devices` (see
 *  `apps/api/src/modules/devices/infrastructure/route/device.routes.ts`).
 *  Used for non-assertion setup/cleanup only — specs that exercise the
 *  create/delete UI flow itself drive it through the page object instead. */
export const deviceApi = {
  create: (name: string) =>
    apiClient.post<CreatedDeviceApiResource>("/devices", { name }),
  list: () => apiClient.get<DeviceApiResource[]>("/devices"),
  delete: (id: string) => apiClient.delete<void>(`/devices/${id}`),
};

export interface ApiTokenApiResource {
  id: string;
  name: string;
}

/** Account module — the API tokens. Cleanup only: the token specs create and
 *  revoke through the page. */
export const apiTokenApi = {
  list: () => apiClient.get<ApiTokenApiResource[]>("/account/api-tokens"),
  revoke: (id: string) => apiClient.delete<void>(`/account/api-tokens/${id}`),
};

export const agentApi = {
  create: (name: string) =>
    apiClient.post<{ agent: { id: string; name: string } }>("/ai/agents", { name, color: 1 }),
  delete: (id: string) => apiClient.delete<void>(`/ai/agents/${id}`),
};
