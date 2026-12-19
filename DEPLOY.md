# Deploy — Guide

Operate production **from your terminal**, without SSHing into a host. Four guided commands — each one prompts for what it needs (arrow-key selection, default = Cancel on anything that touches production), streams the run live, and verifies `/api/health`:

```bash
yarn make-tag         # build the version vX.Y (tests + boot-smoke → GHCR + git tag)
yarn deploy           # ship a version to production and verify /api/health
yarn rollback         # re-ship a previous version
yarn monitor-status   # health of the services on one screen (Backend · Banco · App · Site)
```

**A deploy never drops the WhatsApp connections by itself.** Each version has two images, the API and the **connector** (the service that owns the WhatsApp sessions). `yarn deploy` always ships the API and asks whether to replace the connector too; the default keeps the running one. Replace it on the first deploy, or when the version changes `apps/connector`: the numbers drop for a few seconds and come back by themselves, with no new pairing.

Nothing builds or ships the API on push — cutting and shipping a version is always explicit. Only the static web deploys on its own (Cloudflare Workers, on push to `main`).

## Prerequisites (once)

- **Docker** running and **Go** installed: `yarn make-tag` tests and builds everything on your machine.
- `gh auth login`, then `gh auth refresh -h github.com -s write:packages` (to publish the images). `yarn deploy` uses the same login to pull them on the server, in a temporary Docker config that is erased at the end. To use a narrower token there, export `GHCR_TOKEN` (`read:packages` only).
- **Targets:** `cp infra/deploy.env.example infra/deploy.env` and fill in `API_URL`, `WEB_URL`, `APP_HOST` and `GH_REPO`. The file is gitignored; a variable exported in your shell wins over it.
- **Your SSH key** on the server, and the server ready: `make host-setup` (`infra/RUNBOOK.md` › A).
- Run the commands **from inside the repo**.

Nothing here needs GitHub Actions. The variants that use it are `yarn make-tag:actions`, `yarn deploy:actions` and `yarn rollback:actions` (they need the runner, `infra/RUNBOOK.md`). They do not send the compose file: run `make sync-compose` before them.

> ⚠️ **The first deploy of the rebuild, and of any schema reset (`SCHEMA_RESET=1 yarn make-tag`), starts on empty databases.** Never ship it with a plain `yarn deploy`: follow
> "D) The rebuild: start on empty databases" in `infra/RUNBOOK.md` (wipe, `prisma migrate deploy`, then the API and
> the connector, in this order). Its release notes are in "Release notes that change how to deploy".

## How it works

1. **`yarn make-tag`** — needs a clean checkout equal to `origin/main` (`DEPLOY_REF` overrides the branch). It asks for the version (**minor** `v1.4 → v1.5`, **major** `→ v2.0`, or an exact `vX.Y`), and then, on your machine: type-check · API and connector tests · migrations (only additions since the last tag, and no drift from `schema.prisma`) · `linux/amd64` build of both images · **boot-smoke** (the previous version's schema, then the new API and connector on top of it) · push to GHCR as `:vX.Y` + `:latest` · git tag. A failure before the push leaves **no image and no tag**.
2. **`yarn deploy`** — shows the live version, lists the 3 most recent tags (or type another), asks whether to replace the connector (when the server has none, it goes along), asks for confirmation, and then, over SSH: checks the env files, the database and the Redis · sends the compose file **of that tag** · pulls the images · `prisma migrate deploy` in a temporary container · API (an old worker container is removed) · connector, if it is being replaced (each one has to become **healthy**) · records the live images in `infra/app/.env` · checks `/api/health` on the server (version and connector) and then from outside. It stops at the first step that fails, says whether production was touched, and shows the end of its output and where the full log is. It never reverts by itself. If only the last step fails, the version **is** live: the problem is DNS, Cloudflare, the certificate or Caddy.
3. **`yarn rollback`** — the same command: pick an older version (the list marks it as a rollback). Its image is already in GHCR, so there is no rebuild. Migrations are **not** reverted: keep them additive, so that the previous version still runs on the current schema.
4. **`yarn monitor-status`** — queries the configured targets in parallel and prints a panel (below). Read-only.

## Step-by-step release

1. Merge `develop → main` (the web deploys on its own; the API does **not**).
2. `yarn make-tag` → choose the version → `vX.Y` is published.
3. `yarn deploy` → select `vX.Y` → keep or replace the connector → confirm → watch until ✅.
4. `yarn monitor-status` → the Backend is on the new version and everything is up.

**Rollback:** `yarn rollback` (select a previous version). Old images stay in GHCR → reverting takes seconds.

## `yarn monitor-status` — what it shows

**Backend** and **Banco** are the critical services (exit `1` if either configured one is down; `0` otherwise). A target that is not configured is skipped.

```
📊  Pingo — status de produção

  Backend   api.your-domain.tld/api/health
  ● ONLINE   HTTP 200 · 131ms
     versão      v1.12 · última publicada
     estável     sim
     uptime      5h 38m
     gateway     14/15 dispositivos conectados
     migrations  ✓ em dia · 0 pendentes

  Banco     servidor 203.0.113.20 · via SSH
  ● NO AR
     status      aceitando conexões
     migração    20270109000000_baseline  1 aplicadas · 0 pendentes
     versão      PostgreSQL 15.8

  App       app.your-domain.tld
  ● ONLINE   HTTP 200 · 113ms
     versão      ddcbe65 · main · há 21min

  Site      your-domain.tld
  ● ONLINE   HTTP 200 · 106ms
     versão      — (site não publica version.json)

  ✨ tudo no ar · 4/4 · 1.1s
```

**Where each field comes from:**

- **Backend** — `GET /api/health` (public): `version`, `ok`, `uptimeSeconds`, `gateway.connector` (`up`, `down` or `unauthorized`: the two services have different tokens) and `gateway.devices`, the counts the connector last saved (both absent when `WHATSAPP_ENABLED=false`), and the drift against the newest local git tag. `migrations` comes from the Banco block; without SSH it is inferred from a healthy boot.
- **Banco** — **SSH into the server** (`DATA_HOST`, or `APP_HOST` when it is blank) (same path as `make db-status`, no token): `pg_isready`, `_prisma_migrations` (latest + applied/pending), Postgres version. `/api/health` deliberately omits DB internals (fingerprinting). Without SSH the block degrades to "NO AR (inferido)".
- **App** — `GET WEB_URL/version.json` (written by `yarn build:web`): commit + branch + build time.
- **Site** — `GET SITE_URL/` — status only.

## Versioning

The version is a git tag **`vMAJOR.MINOR`** (e.g. `v1.5`), stamped into the image (`APP_VERSION`, plus `GIT_COMMIT`) and exposed at `/api/health`. `yarn make-tag` validates the format, refuses an existing tag, and warns when a build is already running.

## Advanced infra (Makefile)

The Makefile is the rare layer underneath — it reads the same `infra/deploy.env` (`make VAR=…` overrides it). `make help` lists everything.

```bash
make host-setup               # prepare the server from scratch (safe to repeat)
make apply-env                # .env.prod changed? recreate the API with the live image
make deploy-direct TAG=vX.Y   # fallback without the guided command (uses the compose file on the server)
make deploy-direct-connector TAG=vX.Y   # after it: replaces ONLY the connector (drops the connections for seconds)
make runner-setup             # register the self-hosted deploy runner on the server (optional, once)
make app-status / db-status   # DEEP status (containers, version, gateway, disk, backup)
make logs / logs-connector / logs-caddy   # tail the logs (Ctrl-C to exit)
make ssh-app                  # SSH into the server
```

## Special cases

- **Migrations:** `yarn deploy` applies them before it replaces the API, and the image entrypoint runs them again on boot, when none is left — don't run them by hand; `yarn monitor-status` shows applied/pending. That is correct with the **single** production replica. A second API replica needs `RUN_MIGRATIONS=false`. The connector always has exactly one: a database lock makes a second one refuse to start.
- **`.env.prod`:** lives on the server (`/opt/pingo/app/infra/.env.prod`), outside the image. `make host-setup` creates it from `infra/.env.prod.example`, with its secrets, and never changes an existing one. Edit it there, then run `make apply-env`: a `docker compose restart` does not read it again. `APP_VERSION`/`GIT_COMMIT` stay commented (an `env_file` value would mask the stamped version). With Actions, the runner must be able to **read** the file — the pre-flight aborts with "PRODUCTION UNTOUCHED" otherwise.
- **`.env.connector`:** next to it (template `infra/.env.connector.example`), also outside the image and created by `make host-setup`. `DATABASE_URL` and `CONNECTOR_TOKEN` must match `.env.prod`. After a change: `make deploy-direct-connector TAG=<its version>`.
- **Never run `docker compose up -d` without a service name** on the server: it can recreate the connector too, which drops the connections.
- **The rebuild:** its first deploy wipes the databases and every number is paired again (the warning above). `yarn rollback` across it does not work: go back by restoring the backup taken before.
- **Background work, S3 and the live stream:** what runs in which process (once per cluster or per replica), the bucket's lifecycle rule and what the proxy must do for `GET /api/events/live` are in `infra/README.md`.
- **Web:** automatic on push to `main` (Cloudflare Workers, `infra/RUNBOOK.md` › A). Its `VITE_*` variables are configured there, not in `infra/`.

## Meta app configuration

The official WhatsApp and Instagram connect **only** through "Log in with Facebook" (Facebook Login for Business): the login answers with a code, and the API exchanges it for the business's system-user token, which does not expire. The browser never holds a token. There is no other way to connect either channel.

- **One Meta app** for the whole Pingo (`META_APP_ID`, `META_APP_SECRET`): its secret signs every webhook.
- **Use cases** to add to the app:
  - "Connect with customers through WhatsApp"
  - "Manage messaging & content on Instagram"
  - "Manage Pages" (for `pages_manage_metadata`)
  - "Messenger from Meta" (for `pages_messaging`)
- **Two Facebook Login for Business configurations**, both of the type **System-user access token** with expiration **Never**. WhatsApp uses the login variation "WhatsApp Embedded Signup"; Instagram uses "General" with the assets **Instagram accounts** and **Pages**:

  | Channel   | Permissions                                                                                                                                                                                | Its id goes in                    |
  | --------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------- |
  | WhatsApp  | `whatsapp_business_management`, `whatsapp_business_messaging`                                                                                                                              | `META_WHATSAPP_SIGNUP_CONFIG_ID`  |
  | Instagram | `instagram_basic`, `instagram_manage_messages`, `instagram_manage_comments`, `pages_show_list`, `pages_read_engagement`, `pages_manage_metadata`, `pages_messaging`, `business_management` | `META_INSTAGRAM_SIGNUP_CONFIG_ID` |

  A business has **one** system user per app, and it keeps the permissions of the **last** configuration it logged in with. Give **both** configurations the permissions of **both** rows, or connecting one channel takes the other's away.

  **WhatsApp without the Embedded Signup.** Meta only opens the Embedded Signup (the template "WhatsApp Embedded Signup Configuration…") to a verified Tech Provider; until then its window answers "can't onboard customers right now", and a "General" configuration of system-user token reaches no WhatsApp account. Use instead a "General" configuration of the type **User access token**, expiration **60 days**, with `whatsapp_business_management` and `whatsapp_business_messaging`, and set `META_WHATSAPP_SIGNUP_GRANT=token`: the login answers with the person's token, which reaches the accounts that person manages. Meta extends its access to data only on a new login (about 90 days), so nothing renews it by itself: the device warns 14 days before the end, with a **Reconectar** button that opens the login again, and the daily task marks it disconnected (`CREDENTIALS_INVALID`) once the date passes. Back to `code` (the default) once the Embedded Signup is available.

- **Webhooks:** callback URLs `https://<api>/api/webhooks/whatsapp-official` and `https://<api>/api/webhooks/instagram`, both with `META_WEBHOOK_VERIFY_TOKEN` as the verify token.
- **An unpublished app** only receives events from people with a role on the app.
- **An Instagram account must be linked to a Facebook Page that the person administers**, and that Page must be ticked in Meta's window: a login that reaches no Page of the account is refused, because Meta would never call about it.

The step-by-step and the day to day are in `infra/RUNBOOK.md` › E and E2.

## Database backup

An encrypted dump (`age`) to offsite object storage twice a day, keeping the most recent dumps + GFS weekly/monthly, fully automated (systemd timers).

```bash
make backup-now       # run a dump now + log
make backup-check     # verify retention
make backup-status    # timers + count/latest dumps offsite
make restore-drill AGE_KEY=/path/backup-age.key   # restore rehearsal (does not touch prod)
```

Activation (once — secrets + `make backup-setup`): **`infra/RUNBOOK.md`** · detail: `infra/backup/README.md`.

---

Architecture + runbook + backlog: **`.claude/skills/devops/reference.md`** · infra artifacts: **`infra/`** (`infra/README.md`) · operations: `make help`.

The dump covers the whole database, including the `whatsmeow` schema, which holds the WhatsApp sessions: whoever opens it controls every paired number. **The messages are not encrypted in it either:** whoever opens it reads the conversations of every account. It does **not** include `MESSAGE_ENCRYPTION_KEY`, which seals the receivers' webhook secrets. Keep a copy of that key in your vault, away from the backups: without it, those secrets have to be set again. Before you restore, read "Restore and the WhatsApp sessions" in `infra/RUNBOOK.md`.

## Account modules and password login

Use a **fresh database** for this release. Apply the schema before opening traffic.
There is no backfill of owners, memberships or flags. Keep existing environments intact.
Use matching API, web and connector builds. The connector must understand disabled channels.

1. Check that the mail provider has a configured sender and that the test environment redirects
   mail to an approved inbox. Never paste codes, invitation links or password reset links in logs.
   A provider acknowledgement only confirms submission. Check delivery status separately.
2. Select one pilot account and a separate control account. An operator needs an explicit
   `platform_operator` entry. Account ownership alone does not grant operator rights.
3. In `/platform/modules`, look up the pilot account ID. Record the version and selected modules.
   Review the affected members and invitations. Confirm removals and save. On a version conflict,
   reload the current selection and review the impact again.
4. Check the pilot's effective permissions, login delivery failures, pending jobs, retry rate and
   queue delay. Compare with the control account. A disabled channel stops ingesting new messages.
   Monitor the connector alongside the API. Expand one cohort at a time after these checks pass.
5. If access, delivery or queue behavior regresses, stop expansion. Load the previous selection,
   review it and save as a new version. This restores account modules only. Regrant individual
   permissions explicitly. Review failed personal schedules before rescheduling. Do not replay
   external sends with uncertain outcomes or assume messages missed while disabled can be recovered.

The Redis load test uses an isolated loopback instance selected by `API_TEST_REDIS_PORT`.
The database suite uses `API_TEST_DATABASE_URL` and creates disposable accounts and queues.
Never point either suite at a shared environment.

### Queue health during a rollout

Compare `activeAtStart` with `capacity` on job completion and failure logs for
each local worker pool. A full pool at admission is a sample, not a duration.
Check sustained growth of ready age and failures before adding workers.

Run [queue-health.sql](infra/queue-health.sql) with a read-only connection to the API database.
The report uses pg-boss snapshots from the last 15 minutes and does not access job payloads.
Check the snapshot timestamp and sample count first. Missing rows or stale samples can mean
the monitor has stopped or has not taken its first sample. A missing failure percentage
means there were no measured terminal outcomes. Retries are logged separately as `job failed`
with outcome `retry`. Use the job ID and attempt to follow one delivery.

Compare successive reports. Rising ready counts and oldest wait with active jobs at the
configured concurrency across replicas suggest saturation. Deferred jobs include future
schedules. If ready work ages with idle workers, check API health, per-account concurrency
and database connections before increasing capacity. Pause expansion on sustained backlog
or a rise in failures versus the pre-release window. The report aggregates all accounts.

### Media reconciliation

Run [media-reconciliation.sql](infra/media-reconciliation.sql) with read-only access before
and after the daily cleanup. The report covers pending database claims only. A reference
blocks removal even if the message was soft-deleted. Active leases expire after 30 minutes.
Check the storage provider and the daily job if the oldest pending claim survives successive
sweeps or retries grow. Never remove objects based on a snapshot. References can change
and a failed acknowledgement can leave a claim for an already removed object.

### Operation inventory and correlation

Run `node scripts/operation-inventory.mjs` at the repository root to list router
declarations by module, method, relative template, inline schema and limiter
references, including the source location for inherited or dynamic contracts.
This is a static index. Mounted routers can share relative templates.
Pipe structured Pino JSON lines to `node scripts/operation-cost.mjs` for cumulative
and maximum elapsed milliseconds, volume, 429s, aborts and server failures by
surface, resource, method and registered template. Unmatched requests and
non-string patterns use `other`. Compare equal windows. Elapsed time includes
I/O and streaming. Treat missing operations as unmeasured.

Use `http operation` records for latency, aborts, 429s and errors by surface,
resource and method. Keep IDs out of aggregation labels. The API creates a
request ID and returns it as `X-Request-Id`. Match it to `job enqueued`, then
join by job ID to attempts and outcomes. A child job records its parent job
and attempt. CRM jobs also record their internal event UUID. A deduplicated
enqueue has no new job ID. Deferred jobs and scheduled jobs can start outside
HTTP. Direct transactional history entries do not go through the queue.

| Owner and operation | Budget and ordering | Refresh and failure behavior | Local measurement |
|---|---|---|---|
| Contacts search | 50 by default, max 100, newest creation then ID, search and tag filters | Count on first page, refresh on contact edits, retry the current cursor | 10,000 tied rows in 200 pages |
| Pipeline contact history of deals | 20 by default, max 50, contact scope, descending creation and ID | Refresh on deal writes, preserve previous rows on continuation errors | Six SQL calls for one and twenty origins |
| Pipeline board | 30 per column, stage, status, tags and search, manual or selected order with ID | Coalesce live changes, reconcile optimistic moves on failure | Measure drag and scroll on target device |
| Team membership and invitations | 25 per stream, ascending ID, distinct end markers | Refresh after role, grant or invitation changes, recheck access on the server | Independent stream completion tested |
| Inbox history | Default 50, max 100, chat and direction, time and ID | Live updates, reconnect and cursor recovery | 500 reaction updates, median 2.70 ms over 15 local reads |
| Campaign recipients | 50 per Web request, 10 displayed, status and engagement filters | Keep page until successful continuation, respect Retry-After | Measure with pilot distribution |
| AI actions | Default 30, max 100, status and action filters | Separate list and detail keys, refresh pending decisions | Measure pending list under load |
| Contact import history | Default 20, max 50, newest creation then ID | Refresh on import completion, retry after the server deadline | Measure separately from contact search |
| Instagram interactions | Default 50, max 100, occurrence and ID descending | Refresh on interaction events and reconnect, check channel access | 29 repository cases |
| Official templates | Account list by name, language and ID, per-device list by name and language | Refresh after import or status webhook, retain prior snapshot on failed import | 14 repository cases |
| Device inventory | Device creation ascending, account scope | Reconcile connection changes, refresh after edits | 18 repository cases |
| Cache reads | Per provider and key, source fallback on failure | Invalidate after mutation, enforce security counters separately | 2,000 reads over 20 keys |
| Job queues | Per-worker concurrency, grouping for account-bearing jobs | Inspect attempts, lease age and outcomes before replay | Restart with 101 jobs across two accounts |

Measurements above are synthetic checks. Compare latency percentiles and memory
against a control under comparable traffic before changing limits.

### Cache and traffic policy

- User and device lookups use `CACHE_ENTITY_TTL_SECONDS` (default 60 s).
  Pipeline webhook lookup entries live for 300 s. Failed reads fall back to
  the database. Writes and invalidations are ordered per key **within one process**.
  Redis read-through misses reserve a write for up to 30 seconds. Eviction
  deletes both the value and the reservation atomically across replicas.
  In-flight readers can finish with their original snapshot. After successful
  eviction, an earlier loader cannot republish that snapshot. Failed eviction
  can leave stale data until TTL. Deploy all writers before relying on this.
- Authenticated dashboard requests recheck the session, user version, membership
  and active account in PostgreSQL. Live streams check again every 25 seconds,
  pause event delivery during the check and close on failure or a missed check.
  Existing external operations may finish after a permission change.
- HTTP limits default to 1,000 per IP per five minutes and 200 per user per
  minute. Public API tokens have 120 per minute. Authentication, login verification,
  resend and refresh use separate 10 per 15 minute IP windows. Check 429 responses
  and Retry-After by surface before increasing any budget.
- Redis commands and the overall counter increment each have an 800 ms timeout. Global IP and dashboard user limits fail open on
  shared counter errors. Authentication, OAuth registration and authorization,
  API tokens, Meta credentials, template sync, notice codes, webhook tests
  and email limiters each keep a warm per-process
  counter and use the larger count on recovery. During an outage the aggregate
  allowance may reach the per-process limit times the number of replicas.
  Password login challenges independently enforce their PostgreSQL attempt budget.

See the [approved policies](docs/operating-policy.md) for failure modes and
initial objectives. Deploy database migrations before updating the application.
Keep quota settings and JWT_SECRET consistent across API replicas. Rotating
the secret starts new digest-based request windows.

| Operation | Protected resource | Setting and default |
|---|---|---|
| Password sign-in | Normalized email, including unknown identities | RATE_LIMIT_PASSWORD_MAX = 5 per 15 minutes |
| Password recovery | Normalized email | RATE_LIMIT_RECOVERY_MAX = 5 per hour |
| Invitation and resend | Account, committed invitations only | RATE_LIMIT_INVITATION_MAX = 30 per hour |
| Contact batches and deal imports | Concurrent work per account | CONCURRENT_IMPORTS = 2 |
| Five analytical reports including device activity | Concurrent work per account | CONCURRENT_REPORTS = 3 |
| Future bulk export handlers | Reserved capacity class, no batch export endpoint today | CONCURRENT_EXPORTS = 2 |

PostgreSQL counts fixed windows from the first request. Expired counters reset
on use and are reclaimed in small batches during subsequent requests. Exhausted
budgets return 429 with a wait. An unavailable counter returns 503. Login codes
retain the separate database attempt and resend limits.

Heavy operations use transaction-scoped advisory locks on a separate pool.
Budget up to WORK_CAPACITY_POOL_MAX (default 8) **additional** connections per
process alongside Prisma, pg-boss, listeners and the connector. Do not terminate
idle transactions sooner than the longest admitted operation. Losing a lock
connection releases its slot and logs a warning. Already started work may still
finish. Busy import batches are deferred without spending a failure attempt.
The capacity gate returns 429 for exhausted account slots and 503 for admission
connection failures, both with five seconds of wait. Inspect HTTP operation
durations, 429s and 5xx by route template before adjusting budgets.

Contact and contact-deal cursors are opaque and tied to the account and
result set. Restart pagination from the first page after changing filters,
switching accounts or upgrading from unscoped cursors. A cursor mismatch
returns a client error. Page size and whether to compute a total may change
between reads without restarting the list.

### Read-only pilot check

Use a read-only connection to the intended environment and run
`psql -X -v pilot="$PILOT_ID" -v control="$CONTROL_ID" -v module="$FEATURE_KEY" -f infra/rollout-check.sql`.
Check for two rows and `valid_targets` true before starting. This checks distinct
accounts, active owners and the module catalog. It does not authorize a change.
Record both versions and selections. The module editor preview remains authoritative
for dependencies, effective permissions and revoked grants. Repeat after each change.
A control version or selection change invalidates the comparison. A rollback is a
new pilot version and must leave the control unchanged.

### Manual feature changes in PostgreSQL

For now, the operator applies feature changes directly in PostgreSQL. Deploying
the application leaves existing accounts unchanged. Use the read-only check
above for a pilot with a control account.

1. Confirm the environment, account, authorized operator and current version.
   Record the full current selection. Use the editor preview or the rules in
   [featureSelection](apps/api/src/modules/platform/domain/feature-selection.ts)
   to verify the requested keys, dependencies and affected grants. A selected
   module can be inactive when a dependency is missing. Confirm removals
   before proceeding. Disabling a channel stops ingestion, including history.
2. Mirror the [platform transaction](apps/api/src/modules/platform/infrastructure/platform-repository.ts)
   in one transaction. Skip unchanged selections. Increment
   `account.feature_version` once, matching the target ID, expected version
   and `deleted_at IS NULL`. Roll back unless exactly one account matched.
3. For that account, remove grants in `account_membership_feature` and
   `account_invite_feature` for every revoked key, including dependencies'
   affected modules that remain selected. Apply the selection changes to
   `account_feature`. Record the account, new version, operator ID and full
   `previous` and `selected` arrays in `account_feature_change`. Verify the
   resulting selection and audit entry before committing.
4. Recheck effective access and channel ingestion after commit. Compare
   latency, memory, errors and queue health with the baseline. To revert,
   apply the recorded previous selection through the same steps as a new
   version. Review revoked member and invitation grants separately. Restoring
   a module does not automatically restore those grants.

### Dashboard action permissions

The API checks the active membership and module before each dashboard action.
Administrative actions require the ADMIN role in that account.

| Area | Additional requirements |
|---|---|
| Email connection and bulk campaign commands | ADMIN. Creation, editing, audience preview, scheduling, starting and resuming require CONTACTS. Pausing, cancelling and unscheduling remain available to administrators without CONTACTS. |
| AI actions | ADMIN for agent writes, notification settings and approvals. Phone and dashboard approvals recheck active administrator membership and AI_ACTIONS in the transition itself. The action catalog checks the target modules before execution. |
| Official WhatsApp | Template sends require TEMPLATES in addition to the channel and INBOX. Synchronization requires ADMIN and TEMPLATES. |
| Device operations | Channel and DEVICES administration for pairing and credential changes. Webhook management additionally requires DEVICE_WEBHOOKS. |

Revocation prevents new approvals. It cannot recall an operation already
accepted by an external service. Check delivery state before any retry.

### Isolated dashboard table measurement

Run `node apps/web/scripts/table-sample.mjs` with Node 26 and Chrome installed
(set `CHROME_BIN` to an alternate Chromium executable). This builds the table
alone, serves it on loopback and starts a temporary headless profile per size.
It uses synthetic rows and never starts the application or connects to the API.
The sample checks focus, Enter and Space handlers, accessible name, row count,
indices and the rendered window at both ends. It exits unsuccessfully if the
window reaches 50 rows at either checkpoint or the last row cannot be reached.

On a MacBook Pro M4 Pro at a 1280 × 800 browser window, 10,000 and 100,000 rows
each rendered 17 rows initially and 18 at the end. After forced collection,
JavaScript heap grew by about 1.5 and 9.1 MiB respectively at first render,
then returned to within 0.6 MiB of baseline after unmount. These are samples
of one component with one text column. They exclude native browser memory,
full application data and assistive technology testing.

### Feature defaults

`feature.active` controls automatic assignment at account creation only. The
18 launch keys start active. New keys default to false. Grant a test account
access through the normal versioned account selection while the key is false.
Changing this flag never changes existing grants or versions. Setting it to
true adds the key to future account snapshots. Authorization still requires
the account grant, dependencies and the applicable membership permissions.

### Local acceptance checks

The B02 checks cover concurrent database windows, independent workers, Redis
recovery and stalled commands, HTTP wait headers and client retry deadlines.
Run database specs with a fresh migrated API_TEST_DATABASE_URL and set
API_TEST_REDIS_PORT to an isolated loopback Redis instance. Run ordinary unit
tests separately without API_TEST_DATABASE_URL. The full local run passed
5,429 API tests, 619 database cases and 2,006 Web tests. These are functional
checks and synthetic measurements. Production traffic remains unmeasured.

Use `node apps/web/scripts/table-sample.mjs --fields` for isolated layout
measurements. Name, template, send mode, date and time share the responsive
field height (32 px desktop and 40 px narrow). The date and time share two
equal columns. Multiline fields and wrapping selections may grow.
