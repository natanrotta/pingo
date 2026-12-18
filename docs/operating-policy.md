# Approved operating policy

This is the engineering target. See [deployment](../DEPLOY.md) for observations and rollout procedures. Review budgets against comparable traffic monthly. A policy change does not enable a module or authorize data deletion.

## 01 · Admission and dependency failures

| Budget | Scope and limit | During Redis failure |
|---|---|---|
| HTTP ingress | 1,000 per IP per 5 minutes | Continue ordinary requests and report degradation |
| Dashboard | 200 per authenticated user per minute | Continue ordinary requests with authorization intact |
| Password login | 10 per IP per 15 minutes and 5 per normalized identity per 15 minutes | Warm local IP window plus persistent identity limit |
| Login code | Five attempts, one resend per minute per identity | PostgreSQL enforces the challenge budget |
| Recovery and invitations | 5 requests per identity per hour and 30 invitations per account per hour | Persistent quota required |
| REST and OAuth | 120 per token per minute and 30 per IP per 15 minutes for registration and authorization | Warm process counters |
| Imports, exports, heavy reports | Per account, 2 imports, 2 exports and 3 reports at once | Keep admission bounded independently of Redis |

The local fallback can multiply capacity by replica count. Do not use it as the sole protection for a critical operation. Reject an exhausted budget with 429 and Retry-After. Return 503 when required authorization or security state cannot be established. Wait for the deadline before retrying. Never automatically replay a non-idempotent write.

## 06 · Processing

Preserve the operation ID and tenant scope across retries and restarts. Bound batch sizes and concurrency. Target retry delays of 30, 60 and 120 seconds for transient failures, with backoff and jitter where supported. Report permanent failures. Reconcile uncertain external deliveries before retrying. Keep pg-boss until measured saturation justifies separate workers.

Prioritize authentication and essential events (P0), messages (P1), schedules, automations and AI (P2), campaigns and imports (P3), then reports, cleanup and maintenance (P4). These are service priorities, not a guarantee of cross-queue execution order.

## 07 · Cache and dashboard

Use 60 seconds for user and device metadata, 300 seconds for integration settings and cached catalogs with invalidation. Verify permissions against current grants. Read the source on data cache failures. Preserve only non-sensitive display preferences on the browser. Clear tenant state on identity changes. Keep credentials, message content and customer records out of persistent browser storage.

Use TanStack Query, scoped keys, cancellation, 300 ms search debounce, stable cursors, optional totals and 50 rows by default (100 maximum). Virtualize above 100 rows. Keep 30 deals per board column, 20 per contact and bidirectional message history.

## 08 · Initial service objectives

Target 99.9% monthly availability, p95 of 300 ms for reads, 500 ms for writes, 1,500 ms for heavy queries and 2 s for internal messaging. Target under 0.5% HTTP 5xx, 5 s priority queue delay and 1% permanent job failures. Keep fewer than 50 mounted rows in the reference table. Investigate every duplicate effect and every tenant isolation violation.

Alert on Redis loss, rising queue age, database pool exhaustion, abnormal memory growth, authentication failures, 429 spikes, repeated provider errors, uncertain outcomes, reconciliation failures and grant mismatches. Compare against a control before tuning. These are internal targets pending representative production measurements.

## 02 · Commercial history and audit

The account retains commercial history and authorship during the applicable retention period. Preserve essential events in the same transaction as their source change. Keep a unique operation ID and distinguish users, agents, API calls and automation. Record administrative changes, operator, version and previous assignments. No direct history editing. Show all authorized deals of a contact through pagination.

## 03 · Retention targets

| Data | Target |
|---|---|
| Contacts, deals, commercial history and messages | Account lifetime |
| Media | 12 months, configurable by plan |
| Administrative changes | 24 months |
| Security events | 12 months |
| Technical logs and permanent job failures | 30 days |
| Detailed processing logs | 15 days |
| Temporary webhook payloads | 7 days |
| Temporary imports and completed jobs | 24 hours after completion |
| Import error reports | 30 days |
| Expired invitation metadata | 90 days |
| Authentication codes | Invalidate on consumption or expiry |
| Operational backups | 30 days |
| Closed accounts | 30-day recovery window |

Subscription cancellation, disabling a module and closing an account are distinct actions. Retain messages when media expires. Respect applicable obligations and prior deletions on restore. Audit purge batches and allow interruption. These targets require separate lifecycle implementation and review before any destructive run.

## 04 · Revocation

New accounts receive a snapshot of every feature marked active at creation. New catalog rows default to inactive. The active flag only controls initial provisioning. An explicit account grant works even when the flag is false. Only explicit assignments enable later additions for existing accounts. A membership never exceeds the account grant. Remove only the affected account context, personal OAuth grants and cached tenant state. Preserve other memberships and shared credentials. Recheck invitations when an issuer loses authority. Enforce revocation on the next protected operation, target 5 seconds across tabs and 30 seconds for live streams. Data cache TTL does not confer access.

## 05 · Continuity

Return conversations to the queue, unassign deals and preserve prior ownership history. Pause personal schedules for reassignment and require another authorized approver for pending decisions. Account-approved campaigns, imports and shared integrations may continue after a member leaves while authorized. Suspend personal integrations.

Disabling a channel stops ingestion including history and new sends. Pause disabled schedules, campaigns, AI and module operations. Preserve existing data and credentials. Re-enable ingestion prospectively. Never automatically restore revoked personal grants, backfill missed messages or launch overdue sends or campaigns. Reconcile external work already accepted before any retry.
