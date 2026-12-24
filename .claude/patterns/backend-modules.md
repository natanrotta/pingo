# Backend Structure — Where Every File Goes (Authority)

> The single source of truth for **where** a file lives in `apps/api/src` and what it
> may import. `backend.md` owns **how** code is written (lifecycle, patterns). When
> the two seem to disagree on a path, this doc wins. Vitest checks dependency direction, unsafe raw calls and pilot runtime cycles in
> `src/test/architecture/module-boundaries.spec.ts`.
> `.claude/hooks/post-edit-backend.sh` hints at edit time, the reviewers decide (R30).
> The module is the top-level unit and the layer is a folder inside it. The old
> layer-first shape (`src/domain`, `src/application`, `src/infrastructure`, `src/tests`
> and their aliases) is gone.

## 1. Top level

```
apps/api/
  prisma/          schema.prisma, migrations/, seed.ts, check-local-database.ts
  src/
    main.ts        bootstrap only: error reporter → shutdown plan → background jobs → listen
    modules/       what Pingo does: one module per area, all at the same level
    core/          what makes the app run: the chassis, no business rule
    shared/        what everyone uses and nobody owns: the pure kernel
    test/          cross-module test kit: mocks/, factories/, setup-env.ts
    generated/     Prisma client (build artifact, gitignored)
```

Import aliases: `@modules/*`, `@core/*`, `@shared/*`, `@test/*`, `@generated/*`.
`@generated` points where `generator.output` in `schema.prisma` says. Don't move it.

Four questions decide where a file lives, in this order:

1. Is it a rule or data of the product? → `modules/<owner>/`
2. Does it talk to something that runs outside Pingo? → an adapter behind a port (§4)
3. Is it what wires and boots the app (HTTP, DI, database, config, logging)? → `core/`
4. Would it make sense pasted into any other system, unchanged? → `shared/`

## 2. The module

### 2.1 The request flow

A request always crosses the same folders, in the same order. Whoever understands
this path understands every module:

```
HTTP
 │  infrastructure/route         mounts the route: auth, DTO validation
 │  infrastructure/controller    reads the request, calls ONE use case, returns the envelope
 ▼
 │  application/dto              input and output shape (Zod)
 │  application/use-case         the operation: rules, step order, side effects
 ▼
 │  domain/entity                the data and its invariants
 │  domain/repository, provider  the ports: what the operation needs from outside
 ▼
 │  infrastructure/repository    database (Prisma)
 │  infrastructure/provider      the module's own adapters (connector, webhook HTTP)
 │  core/provider                the generic adapters (Redis, S3, mail...)
```

Arrows only point down. A use case never sees an adapter: it depends on a port, and
the implementation is injected by token. A timer enters the same path through
`infrastructure/job`, in place of route + controller. WhatsApp events do not enter here:
the connector (`apps/connector`, see `connector.md`) writes them to Postgres, and the API
reads them.

### 2.2 Core: the folders of the flow

```
modules/<module>/
  <module>.module.ts            registers the module's classes (the container calls it)
  domain/
    entity/                     state and invariants
    repository/                 repository ports
  application/
    use-case/<feature>/         one operation per file, grouped by feature (+ an index.ts barrel)
    dto/                        input and output
  infrastructure/
    route/
    controller/
    repository/                 Prisma, and the cache decorators over it
  test/                         factories, in-memory and fake implementations
```

A folder the module has no file for doesn't exist: `user` has no `application/` (its
use cases live in `auth`), and `public-api` has no `domain/` (it reuses the use cases of the modules it serves; its
`public-api.module.ts` only binds the ports of `ai-actions` it implements). The reference module is `devices`.

### 2.3 Optional folders: closed list, each with its trigger

| Folder | Exists only when... |
|---|---|
| `domain/value-object/` | there is a vocabulary or a pure rule with no identity (`device-status`, `wa-jid`) |
| `domain/provider/` | the module owns a port that is not a repository (the WhatsApp gateway, the webhook sender) |
| `application/service/` | logic shared by use cases, or a builder/template they call (flat); also a channel module's implementation of the `conversations` channel port, which only adapts its own use cases |
| `application/action/` | the module serves agents (`public-api`, and only it): one file per group of the policy, each with the writes an agent may ask for as `AgentAction`s (`defineAction` of `agent-action.ts`: the arguments, `plan`, which names the action of the policy and describes it for the user, and `execute`, which calls the use case the dashboard calls). `toTool` turns one into an MCP tool that runs through `RunAgentActionUseCase` of `ai-actions`, so no write skips the policy; `unruled` is the one way out, for a call that is not an action of the policy (a handoff to the user) |
| `infrastructure/provider/` | the module implements one of its own ports, or a port another module owns and cannot implement without importing back (`public-api` implements four of `ai-actions`: §7); the adapter of a queue port over `IJobQueue` lives here too (`email-marketing`, `conversations`) |
| `infrastructure/middleware/` | the module owns an HTTP guard no other module uses (`public-api`: the `pgo_` guard and the MCP guard that also takes an OAuth token, `oauth` for the per-IP limits of its public endpoints, `auth` for the local-only routes, `webhooks` for the limit of its test sends, `ai-actions` for the limit of the verification codes of the WhatsApp notices, `whatsapp-official` for the limit of the manual template sync, and `pipeline` for the limits and the 64 KB body of its public inbound webhooks). One that two modules use goes to `core/http/middlewares` (the signed body of Meta's webhooks and the limit of Meta's token checks) |
| `infrastructure/job/` | the module has background work: the jobs it runs on the queue, which `core/service/background/background-jobs.ts` starts |
| `infrastructure/health/` | the module reports to `GET /api/health` |
| `constant/` | there is a fixed value with a business name |
| `util/` | there is a pure function with a business name (`email-marketing`: the HTML sanitizer) |

When one of these folders exists, it has exactly this name. Type folders are singular
and flat: only `use-case/` groups its files, by feature. A new kind of folder is an
architectural decision: add its row here in the same change.

### 2.4 Where each thing goes

| What it is | Where it lives |
|---|---|
| A call to an external service | an adapter behind a port (§4) |
| A library that runs inside the process (hash, JWT, log) | `core/` |
| HTTP input or output shape | the Zod schema in `application/dto`; a wire shape the web reads also goes in `@pingo/shared-types` |
| The shape of business data | inside the `.entity.ts` |
| A port another layer implements | `domain/repository` or `domain/provider`; `shared/provider` when any module may use it |
| A status or type union that goes on the wire | an `as const` array in `@pingo/shared-types`, re-exported by `domain/value-object` |
| A type used by one file | in that file |
| A pure function with no business name | `shared/util` |
| A pure function with a business name | the owning module's `util/`, or `domain/value-object` when it is a rule |
| A function that needs DI or does I/O | not a util: it's an `application/service` or an adapter |
| A fixed value | the owning module's `constant/`, or `shared/constant` if it has no domain |

### 2.5 Folder, suffix, content

| Folder | Accepted suffix | Rule |
|---|---|---|
| module root | `<module>.module.ts` | the only loose file |
| `domain/entity` | `.entity.ts` | class with state and getters |
| `domain/value-object` | named by purpose | union, constant or pure rule; no DI, no I/O |
| `domain/repository` | `-repository.interface.ts` | only `interface` and `type`; no Prisma import |
| `domain/provider` | `.interface.ts` | only `interface` and `type` |
| `application/use-case/<feature>` | `.use-case.ts` + `index.ts` | one class with `execute()` per file; a helper two use cases share may sit next to them |
| `application/service` | `.builder.ts`, `.generator.ts`, `.template.ts`, `.service.ts` | |
| `application/action` | `<group>.action.ts` + `index.ts` | exports `<GROUP>_ACTIONS`, a list of `AgentAction`; `index.ts` joins them as `AGENT_ACTIONS`. `agent-action.ts` (the framework) and `action-body.ts` (what the user reads of an action) are its two helpers. Resolves use cases from the container, never a repository's Prisma class |
| `application/dto` | `.dto.ts` | |
| `infrastructure/route` | `.routes.ts` | |
| `infrastructure/controller` | `.controller.ts` | thin: resolves the use case, returns the envelope |
| `infrastructure/repository` | `prisma-<x>.repository.ts`, `cached-<x>.repository.ts`, `.transaction.ts` | one repository per aggregate (`auth` and `user` still use the older `-repository.ts` ending) |
| `infrastructure/provider` | named by what it adapts (`connector-whatsapp.gateway.ts`) | implements a port of this module (in `public-api`, of `ai-actions`) |
| `infrastructure/middleware` | `.middleware.ts` | |
| `infrastructure/job` | `.job.ts` | |
| `infrastructure/health` | `-health.ts` | |
| `test` | `.factory.ts`, `in-memory-<x>.repository.ts`, `fake-<x>.ts` | |

Every `.spec.ts` sits next to the file it tests. A spec with no sibling guards
something wider than one file: `core/config/env-example.spec.ts` (env templates against
the schema) and `core/http/routes/route-mount.spec.ts` (`B-C14`).

### 2.6 One kind of module

Every area is a module at the top of `modules/`, with the same skeleton. There are no
submodules: "belongs to the device" is an import (messaging imports devices), never a
folder inside another module. Two rules decide the cut:

- **Its own aggregate and use cases** → its own module (`devices`, `messaging`, `webhooks`).
- **More use cases on the same aggregate, or the same table and transaction** → it goes
  inside the owner (the Signal keys live in `devices`, the API token in `account`).

The container (`core/container/index.ts`) calls every `register<Module>Module`; a module
never registers another one.

## 3. Names

Existing module names are kept as they are (`devices` and `webhooks` are plural). Inside
a module, every type folder is singular (`entity`, `use-case`, `route`, `controller`).
Files are kebab-case, and the suffix says what the file is (§2.5). `core/http` and
`src/test` keep their plural folders (`middlewares/`, `helpers/`, `routes/`, `types/`,
`mocks/`, `factories/`). Renaming folders is never part of a feature.

API URLs are a public contract of the web and of the integrators on `/api/v1`: the
folder or file name never changes the path it serves.

## 4. What runs outside Pingo

There is no separate folder for external services. An adapter lives in one of two
places, and the port always lives with whoever needs it:

| Kind | Port | Adapter |
|---|---|---|
| Generic: any module may use it | `shared/provider/<x>.interface.ts` | `core/provider/<kind>/` |
| Product-specific: one module owns the conversation | `modules/<m>/domain/provider/` | `modules/<m>/infrastructure/provider/` |

| Service | Adapter | Port owned by |
|---|---|---|
| WhatsApp, through the connector's internal HTTP API | `modules/devices/infrastructure/provider/` | `devices` |
| MCP (`@modelcontextprotocol/server`), which serves agents | `modules/public-api/infrastructure/provider/` | no port: it is an entry point, like Express |
| The cipher of the stored secrets (`node:crypto`) | `core/provider/cipher/` | `shared` |
| Meta's Cloud API (HTTP) | `modules/whatsapp-official/infrastructure/provider/` | `whatsapp-official` |
| Meta's API for Instagram (graph.facebook.com) | `modules/instagram/infrastructure/provider/` | `instagram` |
| Postgres `LISTEN` (`pg`), which Prisma cannot do | `modules/events/infrastructure/provider/` | `events` |
| The customer's webhook URLs (HTTP) | `modules/webhooks/infrastructure/provider/` | `webhooks` |
| The metadata document of an OAuth client (HTTPS, a URL a stranger chose: SSRF guard, no redirect, 5 s, 16 KB) | `modules/oauth/infrastructure/provider/` | `oauth` |
| MillionSend, the customer's e-mail campaigns (HTTP, Resend's wire format) | `modules/email-marketing/infrastructure/provider/` | `email-marketing` |
| Redis: cache (and the rate-limit store, in `core/http/middlewares`) | `core/provider/cache/` | `shared` |
| S3 | `core/provider/storage/` | `shared` |
| E-mail: Resend, plus a console stand-in | `core/provider/mail/` | `shared` |
| GitHub Actions: CI runs | `core/provider/ci/` | `shared` |
| node_exporter: host metrics | `core/provider/metrics/` | `shared` |
| Bugsnag | `core/service/error-reporter/` (a facade; a module reaches it through the port `IErrorReporter`, implemented there by `facade-error-reporter.ts`, for a failure it handles itself) | `core`; the port is `shared`'s |

**An SDK is imported only in its adapter.** The existing exceptions are in §11.
**The API never talks to WhatsApp.** Only `apps/connector` does. The API calls it through
`IWhatsAppGateway` for what needs the live connection (pair, pause, unlink, resolve a
number, download a file). Everything else is a row in Postgres (`connector.md`).

**Not an external service:** a library that runs inside the process (bcrypt,
jsonwebtoken, pino). It belongs to the chassis. Prisma isn't one either: the
database is Pingo's own, and the repository is the module's own infrastructure.

## 5. `core/`: the chassis

```
core/
  config/        env.ts (dotenv + parse, the only reader of process.env) over
                 schema/<concern>.schema.ts (Zod, one file per concern)
  container/     DI: tokens.ts, index.ts (composition root)
  database/      prisma/ (client, error mapper, database status) and the local-database
                 guard used by the seed and by `db:prepare`
  http/          app.ts, logger.ts, routes/ (aggregator), middlewares/, helpers/, types/
  provider/      implementations of the generic ports (cache, storage, mail, jwt,
                 hash, cipher, logger, ci, metrics, queue)
  service/       process-level glue: error-reporter/, lifecycle/ (graceful shutdown),
                 background/ (starts the jobs of the modules, and the daily tasks)
```

**Composition roots** — the only files allowed to import modules freely:
`core/container/index.ts`, `core/http/routes/index.ts`, `core/http/app.ts`,
`core/service/background/{background-jobs,daily}.ts` and each module's `<module>.module.ts`.

**DI: always register with an explicit token.** The dev runtime (`tsx`/esbuild) does
not emit `design:paramtypes`, so a constructor parameter typed only by its class,
with no `@inject(...)`, resolves to `undefined` at runtime. The production `tsc` build
does emit it, which makes the bug dev-only and easy to miss, and unit specs build
dependencies by hand so they never catch it. Every injectable consumed by another class
gets a token in `core/container/tokens.ts`, a registration in its `<module>.module.ts`
(generic providers and config values: `core/container/index.ts`), and
`@inject(DI_TOKENS.X)` at the call site. Never `resolve("String")`. The one class token
in use is a cache decorator injecting the Prisma repository it wraps
(`@inject(PrismaDevicesRepository)`).

**Registration order.** The container registers the modules first and the generic
providers after. A factory that needs one of those providers must resolve it lazily
(`instanceCachingFactory`), never at registration time. A class that keeps state in
memory must be a singleton. Everything else a controller resolves stays per request.

## 6. `shared/`: the pure kernel

```
shared/
  constant/    defaults, image-upload
  dto/         common.dto.ts (the uuid param every module shares)
  error/       AppError hierarchy; error-codes re-exports the catalogue of @pingo/shared-types
  i18n/        index, zod-error-map, locales/{pt-BR,en,es}
  provider/    generic ports (cache, storage, mail, hash, jwt, logger, error reporter, cipher...)
  util/        domain-free helpers, named by purpose (with-cache, ssrf-guard, safe-s3-delete, retry-later...)
```

No product state and no module import. Membership test: would the file make sense pasted
into an e-commerce app? If its name mentions a product concept (`device`, `outbox`,
`webhook`, `api-token`), it belongs to the owning module.

## 7. The dependency law

```
inside a module:  infrastructure -> application -> domain
across modules:   only the other module's domain/ and application/; never infrastructure/
module       ->  shared; from core only tokens (any layer) and, in infrastructure/, the
                 Prisma client, the error mapper, HTTP middlewares and helpers, and config
core         ->  shared; modules only from the composition roots (§5)
shared       ->  nobody
any layer    ->  @pingo/shared-types (type-only in domain/, except re-exporting its value arrays)
the module graph has no cycle
```

Today's graph is `ai-actions → account, devices` (who a token lets connect; the webhook URL rule of its DTO), `auth → user`, `contacts → custom-fields`, `email-marketing → contacts, user`, `pipeline → ai-actions, contacts, custom-fields`, `conversations → ai-actions, devices` (an assignee may be an agent; `ai-actions` never imports it), `events → conversations,
devices`, `messaging → conversations, devices`, `webhooks → conversations, devices, events`, `replies → conversations, devices`, `whatsapp-official → conversations, devices`,
`instagram → conversations, devices`, `oauth → ai-actions` (an authorization is of one agent: it reads `IAgentsRepository` and the key rule; `ai-actions` never imports it), and
`public-api → account, ai-actions, contacts, conversations, devices, email-marketing, events, instagram, messaging, oauth, pipeline, replies, user, webhooks, whatsapp-official`:
it is the surface of every area, so it imports all of them and nobody imports it.
`ai-actions` runs what an agent asks for and never imports the modules that do it: it owns four ports
(`domain/provider`) that `public-api/infrastructure/provider` implements and `public-api.module.ts` binds:
`IAgentActionCatalog` (`agent-action.catalog.ts`: runs an approved action again, over `AGENT_ACTIONS`),
`IAgentWorkGateway` (`agent-work.gateway.ts`: the chats and the deals of an agent, over `conversations` and `pipeline`),
`IActionWebhookSender` (`action-webhook.sender.ts`: the signed call of a decided action, over the sender of `webhooks`) and
`INoticeChannel` (`notice.channel.ts`: what the notifier sends and receives, over the send queue of `messaging`, the stored messages of `conversations` and the log of `events`; it never goes through `SendMessageUseCase`).
What needs the events' listener (the job that reads the notifier's answers) is handed its `subscribe` by `core/service/background`.
`messaging`, `whatsapp-official` and `instagram` never import each other: the ways to send have nothing in common. Keep it
acyclic. When the arrow would have to point back:

- **To react to something that happened on WhatsApp**, read the device's event log
  (`IDeviceEventsRepository`) and keep your own cursor, as `webhooks` does. It survives a
  restart, which an in-process event would not.
- **To read something another module owns**, inject a function through a token.

The day a `shared/` file needs to import a module, that's proof it was never shared.

## 8. AI

There is no AI module yet. The first AI feature builds the foundation with `/ai-backend`:
the LLM port, its adapter, usage logging. It follows this doc like any other area: the
port in `shared/provider/`, the adapter in `core/provider/llm/`, the feature in its own
module, and its prompt next to the use case that calls it. The `openai` and
`@langchain/*` packages are in `package.json` but nothing in `src/` imports them.

## 9. The modules

Pingo is a multi-tenant WhatsApp gateway: an `account` connects WhatsApp numbers
(`device`) through the connector and gives agents and integrations access to them: the
dashboard, the public token API, MCP and signed outbound webhooks.

| Module | Owns | Prisma models |
|---|---|---|
| `account` | the tenant's API tokens: named and hashed at rest. A token only says who connects: `agent_access` is every agent of the account (`ALL`) or the ones in `agent_ids` (`SELECTED`); what an agent may do is the agent's policy (`ai-actions`), never the token's | `account`, `api_token` |
| `ai-actions` | the AI agents of the account and what they may do. An `agent` has a `key` (the id in the URL of its MCP connection, unique among the live ones: `agent_key_live`), a name, a colour (`agent_color_chk`), on or off, where it came from (the dashboard, or a connection that named a key nobody had), a policy (one mode per action of the catalog in `@pingo/shared-types`: `direct`, `approval`, `blocked`; the actions that can never run without a person refuse `direct`) and an optional response webhook whose secret is sealed at rest and shown once. `ResolveAgentUseCase` turns the key of a connection into the agent the token may use, creating it when the token is of every agent; `/api/ai/agents` is the dashboard's CRUD. Avisos e aprovação pelo WhatsApp (`use-case/notices`, `/api/ai/notifications`): the account's notifier (a hidden device of `devices`), the user's number verified by a code (only its keyed hash is stored; 10 minutes, 5 tries, one a minute), the two switches and the approval message (`notice-message.ts`: the variables, single-pass rendering). The job `ai-action-notice` sends the notice of an approval, a handoff or a failure and writes `notice_sent` / `notice_failed` in the action's history; the job `ai-notice-replies` reads the notifier's log past `reply_cursor` and decides through `DecideAiActionUseCase` (`via: "whatsapp"`), only for a text of the verified number (`notice-reply.ts`) | `agent`, `ai_notification_settings` |
| `contacts` | the people of the account and their tags, the same in every channel and device. A contact has a name, an e-mail (lower case, one live contact per e-mail and account: the partial unique index `contact_email_key`) and a phone, which is a row of `phone` in E.164 (`domain/value-object/phone.ts` over `libphonenumber-js`, Brazil when typed without `+`; one row per number and owner type, so a phone that only a deleted contact holds goes to the next contact that asks for it). The database asks for neither, since a contact of a channel may have none; the dashboard and the import ask for one. Deleting is soft and final (the user's decision): a deleted contact is never written again, its chats are deleted with it (`bulkDelete`), what the person sends afterwards on any channel is dropped before it is stored (`inbound_dropped`, through `core/database/chat-contact.ts` `isInboundDropped`; the trigger `message_live_chat` refuses a message for a deleted chat with SQLSTATE PD001, read only through `isDeletedChatRefusal`: an inbound writer takes it as a drop, an outbound one (a send, an Instagram answer, an outbox carrier) as `CHAT_NOT_FOUND`) while no live contact holds the person, and an import with its e-mail or phone creates a new contact, which takes the phone, and then what the person sends goes to it with the deleted one's identities (a HANDOVER) (`ImportContactsUseCase`: up to 500 lines, matched by e-mail, else by phone, live contacts only; it fills only what a line carries and rejects a bad line with its position). The dashboard's list (`POST /contacts/list`) pages by keyset (`created_at, id`), says the total of the filter and searches through indexes only: trigram on `contact_search_text(name, email)` and on `phone.e164`. It also filters by the e-mail campaigns a contact took part in or not (`campaigns.participated` / `notParticipated`, 20 ids each: a recipient row not SKIPPED), reading `email_campaign_recipient` as a table in `PrismaContactsRepository` (scoped by the account): importing `email-marketing`, which reads the contacts, would close a cycle. A tag's label is one per account whatever its case (`tag_label_key`); deleting a tag is for good and takes it off every contact. Every person chat points to its contact (`chat.contact_id`, one live chat per contact and device, none for a group), by the commit (the deferred constraint trigger `chat_person_contact`); the chat says nothing else of the person (no phone, BSUID, IGSID or username; `name` and the photo are a group's only, `chat_group_only_chk`). A WhatsApp chat is found by its JID (the channel's address) and linked by `core/database/chat-contact.ts` `linkWhatsAppChat` / the SQL `link_whatsapp_chat` with the phone and name the message gave (the connector's `upsertChat`, `openWhatsAppChat`); an official or Instagram chat is found through its contact by `personChat` / `person_chat` (the contact of the BSUID / IGSID, else the previous BSUID, else the chat a send knew, else the phone / username; created when none; with `inbound` it raises PD001 for a person deleted meanwhile). Both run in the writer's transaction (`core/database/transaction.ts` `inTransaction`, which retries a deadlock or a 40001), and the writer goes on with the chat they return. Every writer takes the person's identity keys (`lock_person_keys`, sorted advisory locks; `lock_whatsapp_person` for a WhatsApp writer before it writes the chat row) before any chat or contact row lock: one order for all, or two writers of one person deadlock. A send addresses the person from the contact's identities (`findChatPerson`: the newest by `updated_at`, which `resolve_chat_contact` touches when a channel says an identifier again; official: phone, else the BSUID of its scope; Instagram IGSID). The rule is one SQL function, `resolve_chat_contact` (migration `chat_contact`): `messaging_identity` (channel, type, scope, value) finds the contact; a phone with no identity yet links to the contact that has it in `phone`; none creates one (`source` and `name_source` CHANNEL); identifiers of two contacts merge them (`merge_contacts`, same account only: the older stays with identities, tags, chats and empty fields, a USER name wins, the other gets `merged_into_id` + `deleted_at` and loses its phone row and photo, a row of `contact_merge` records the ids that moved and whether an e-mail was dropped (never which), and two chats of one device become one, the one with the channel's own key staying: `kept_chat`); a phone or username that shows up with a different LID / BSUID / IGSID moved to that person instead. The channel's name (120 characters at most, no control characters) fills the contact's while `name_source` is CHANNEL. A deleted contact is absent to the rule: a conversation a user starts with its person (WhatsApp: `releaseDeletedChats` frees the deleted chats' JIDs, then the writer; official / Instagram: `personChat` finds live chats only) gets a new contact, which takes its identities and phone (a HANDOVER row of `contact_merge`, ids only), and no merge picks a deleted contact. Every read of who a person is (name, photo, and the phone / username / IGSID / BSUID of the chat's channel, the newest identity) goes through `core/database/chat-person.ts` (`CHAT_PERSON`, `personOf`); a group's name and photo stay on the chat. The chat's identity columns are gone (migration `chat_identity_columns_gone`): the guard `core/database/chat-identity-reads.spec.ts` (and the connector's twin) fails on any code that names them, and `core/database/chat-columns.db.spec.ts` checks the schema. A rename or new photo of a contact, or a phone / username added to it, tells its chats live (`contact_live`, `identity_live` → `chat.updated`) | `phone`, `contact`, `tag`, `contact_tag`, `messaging_identity` |
| `pipeline` | the account's sales pipelines (Kanban): groups, origins, stages and deals, under `/pipeline-groups`, `/pipelines`, `/deals` and `/lost-reasons`. Every write that places a deal locks the pipeline row FOR SHARE, then the deal (a status change), then the stage it goes to FOR UPDATE, and puts it at the top of that stage; a stage save holds the pipeline FOR UPDATE, so the two never interleave. A column is read a page at a time by `(position, id)` or `(stage_entered_at, id)` with a cursor of that order (`domain/value-object/deal-cursor.ts`); the counts of the board and every column share one filter (`filterSql`), whose search reads the contacts' `contact_search_text` / phone columns and their trigram indexes, and whose tags match the deal's or the contact's (`contact_tag`). Deal tags are the account's contact tags (`ITagsRepository`, `assertAccountTags` from `contacts/application`). A group (name, `tag_color`, emoji) holds origins; one group per account is the default (`pipeline_group_default_key`, a partial unique) and is never deleted. An origin is a `pipeline` with its stages: Base (ENTRY) is always first (`pipeline_stage_entry_first_chk`: position 0) and Concluído (EXIT) one per pipeline (`pipeline_stage_entry_key` / `pipeline_stage_exit_key`, partial uniques); that EXIT stays last, and that a deal is OPEN outside EXIT and WON / LOST inside it, are the use cases' rules (`Deal.moveTo` / `close` / `reopen`), the DB only checks `closed_at` against the status (`deal_closed_chk`, `deal_lost_reason_chk`). Group and pipeline names are unique per account whatever the case (`lower(name)` uniques). Stage positions are integers, unique per pipeline by a DEFERRABLE INITIALLY DEFERRED constraint (`pipeline_stage_position_key`, modeled as `@@unique(map:)` so the schema shows no drift), so a reorder swaps them in one transaction. A deal is a contact in an origin (a contact may have many, even in one stage), with its own tags (`deal_tag`) and a fractional key `position` (`domain/value-object/deal-position.ts`, base 62 in ASCII order) in a `TEXT COLLATE "C"` column, unique per stage: JavaScript's `<` and Postgres sort it the same way; a key past `MAX_DEAL_POSITION_LENGTH` is the move use cases' cue to renumber its stage (Etapa 3; nothing renumbers yet). Every FK is composite with `account_id`, so nothing links across accounts or a stage of another pipeline; a stage with deals cannot be deleted (NO ACTION, not RESTRICT, so the cascades from `pipeline` and `account` still run). `reopen_stage_id` is a single-column FK (SET NULL when the stage goes), written only by `Deal.close` from the deal's own stage. The trigger `contact_deals` (`AFTER UPDATE OF deleted_at` on `contact`) deletes the deals of a contact deleted for good and hands those of a merged one to the contact that stays (locked FOR NO KEY UPDATE, the lock the merge takes on it next; deleted meanwhile, the deals go instead). A new deal locks its live contact FOR SHARE (`PrismaDealsRepository.create`), so a delete running then waits and its trigger takes it. The trigger relies on `merge_contacts` setting `merged_into_id` and `deleted_at` in one UPDATE (`core/database/pipeline-contact.db.spec.ts`). All of this SQL is hand-written in migration `20270104100000_pipeline_foundation`. A deal is with the account's user, with an agent or with nobody (`assignee_user_id` / `assignee_agent_id`, at most one: `deal_assignee_chk`); the reads give the assignee by name through those keys (a deleted agent keeps its name), the board's filter takes it (`user`, `none` or one agent), `AssignDealUseCase` gives a deal to someone (`PUT /pipeline/deals/:id/assignee`) and `ClaimDealForAgentUseCase` is the rule of every write an agent makes: one conditional UPDATE takes a deal that is with nobody, its own deal is fine, any other is 403 `AGENT_NOT_ASSIGNEE`. The history of a deal (`GET /pipeline/deals/:id/history`) is `crm_event`, insert-only: a use case finishes its change and hands `CrmEventRecorder` (`application/service/crm-event-recorder.ts`, which other modules call too) the event complete, with its time, its author and the names of the moment; the recorder gives it an id and asks for one `crm-event` job per event, keyed by that id (`infrastructure/job/crm-event.job.ts`), which inserts the row with `ON CONFLICT (id) DO NOTHING` and reads nothing again. An event that cannot be asked for never fails the change: it is logged and reported. Only `CHAT_STARTED` is written by the database, by the trigger `message_chat_started` on the first message of a person's chat, for the contact's open deals | `pipeline_group`, `pipeline`, `pipeline_stage`, `deal`, `deal_tag`, `crm_event` |
| `custom-fields` | the templates of custom fields and what each contact and deal answered. A template belongs to no kind of record: `contact_custom_template` and `deal_custom_template` link it (up to five per record), `contact_custom_value` and `deal_custom_value` hold the answers by field. A template with `applies_to_contacts` or `applies_to_deals` is linked, with its default values, to every new record by the triggers `contact_custom_defaults` and `deal_custom_defaults`, whatever path inserts it; the dashboard's create forms send their own choice instead (`replaceCustomFields` in `core/database/custom-field-tables.ts`, in the transaction that creates the record). An option answer holds the option's id, so a rename rewrites nothing; a field or option taken out is archived, and a field with answers keeps its type. Unlinking keeps the answers. The trigger `contact_custom_fields` erases them with a deleted contact and moves them in a merge | `custom_field_template`, `custom_field`, the two link and two value tables |
| `email-marketing` | the account's MillionSend connection and its e-mail templates (stage 1 of bulk e-mail). The connection is one per account: the customer's API key sealed by `SecretCipher` (context `millionsend:<accountId>`; only its last 4 characters are ever read back, and it never reaches a response, a log or an error), the sender and its domain, which MillionSend must say can send campaigns (verified, sending enabled, the customer's own domain: never the shared `*.millionsend.email` row) before anything is saved; only a key MillionSend refuses (401) marks it INVALID (a key that does not open here is a 503 `EMAIL_CONNECTION_KEY_UNREADABLE`), and a test that finds the domain no longer sending clears `domain_verified_at`. A template is only a name, a subject (one line, no control or bidi character) and HTML sanitized on save (`util/email-html-sanitizer.ts`, parse5; too deep or too many elements is a 422 `EMAIL_TEMPLATE_HTML_REFUSED` with `details.reason`), sent as it is: no variables (`{{x}}` is literal text), no button link, no preheader. At send time (and in a test send and the dashboard's preview) `withUnsubscribeFooter` of `@pingo/shared-types` appends the unsubscribe footer. The local seed gives the demo account the templates of `util/seed-email-templates.ts` and a contact at Amazon SES's mailbox simulator. Its body is parsed by the module's router (1 MB, after the session; `core/http/email-template-body.ts` keeps the 10 KB parser off those two requests). A test send goes to the signed-in user only (5 a minute per account); saving the key or the sender and testing the connection, 10 a minute per account. The adapter is `infrastructure/provider/millionsend-email.provider.ts` behind `IEmailCampaignProvider`. Campaigns (stage 2): a template sent to an audience of contacts, read through the port `IEmailAudience` (`ContactsEmailAudience` over the contacts module's `findAudience`, the contacts list's filters; never the `contact` table, except the recipients list's `search`, which matches the e-mail or the live contact's name through the recipient's own relation in one keyset query), saved as recipients when the campaign is saved (10 000 at most; a contact without an e-mail or unsubscribed never is; 50 open campaigns per account, 409 `EMAIL_CAMPAIGN_LIMIT_REACHED`). Canceling settles what was not sent as SKIPPED `canceled` in the same transaction. A campaign is a draft, SCHEDULED (5 minutes to 90 days ahead, held by Pingo), SENDING, PAUSED (with `paused_reason`), COMPLETED or CANCELED; it copies the template's subject and HTML when it leaves DRAFT, so a later edit or deletion of the template changes nothing. There is no A/B test: a campaign is just a campaign. Every statement that writes `email_campaign` or `email_campaign_recipient` tells the dashboard's live stream `email_campaign.updated` once per campaign (statement-level triggers with a transition table, migration `20270102100000_email_campaigns_v2`; the notice is `{a, t, e}`, no device). The connection keeps the plan's daily quota (`plan_daily_limit`, read on connect, on a replaced key and at each test) and the user's `daily_limit` (the plan's on connect; `PATCH /connection` takes 1 to the plan's, else 422 `EMAIL_DAILY_LIMIT_ABOVE_PLAN`; lowered with the plan in the same transaction, never raised); the sends use `daily_limit`. A scheduled campaign has an `email-campaign-start` job at its `scheduled_at` (`StartScheduledEmailCampaignUseCase`); a new time asks for a new job, and a job whose campaign is no longer due at that time does nothing. The sends are the `email-send` job of each account (`infrastructure/job/email-sends.job.ts`, key = the account), asked for when a campaign starts or resumes, a connection is saved or tested and the daily limit changes; at boot the accounts with SENDING campaigns and the SCHEDULED campaigns are asked for once. A job runs one turn (`SendAccountEmailsUseCase`): it pauses the SENDING campaigns of an account with no ACTIVE connection, waits out `quota_resets_at` and `send_retry_at`, and under a lease written on the connection row (`send_lease_id`/`send_lease_until`, 120 s; no transaction or lock is held across MillionSend calls), within a 30 s budget, it sends up to 50 e-mails inside the day's quota (the connection's limit less the larger of Pingo's count and MillionSend's `GET /usage`, not asked once Pingo's count spends the day), in turns across the account's campaigns; each recipient is marked SENDING before its send, with its own id as the idempotency key, and MillionSend's refusals map to the recipient (SUPPRESSED, FAILED for an explicit refusal), the account (quota until the 00:00 UTC after the 429 in `quota_resets_at`; 5xx/timeout: the recipient stays SENDING with no attempt counted and the account backs off 5 minutes in `send_retry_at`; 401 INVALID, 403 PAUSED) and the campaigns (PAUSED). The turn says when the account's job runs again (the next turn in 2 s, the end of the quota or of the outage, or never), and the job asks for itself. Every campaign e-mail carries an unsubscribe link (a footer always appended) and the RFC 8058 headers; the link is `<API_PUBLIC_URL>/api/email/unsubscribe/v1.<recipient id>.<HMAC>` (`HmacUnsubscribeLinks`, a key derived from `MESSAGE_ENCRYPTION_KEY`; the first secret signs, previous ones may be passed to keep verifying after a rotation), public, before the CSRF check, its token redacted by `core/http/path-only.ts` in every log: GET (30 a minute per IP) shows a confirmation and changes nothing; POST (the page's button or one-click, 600 a minute per IP: a mail provider's shared IPs; the HMAC is the protection) writes the address the e-mail went to into the account's suppression list `email_suppression` (`IEmailSuppressionsRepository`, lower case, unique per account: the one source of truth of an opt-out, surviving the contact's deletion and re-creation; a permanent bounce, a complaint and MillionSend's own list are added by the webhook) and stamps the recipient's `unsubscribed_at`; a signed link whose recipient is gone answers the same success. `ContactsEmailAudience` flags a contact whose current address is suppressed, so neither the audience nor the send job sends to it (SKIPPED `unsubscribed`). `API_PUBLIC_URL` (core env) must be a public https URL outside local/test or the API refuses to boot; the send job also pauses the account's campaigns (`unsubscribe_link_unusable`) when the links are not usable. Their bodies (1000 contact ids) take the 64 KB parser of `core/http/app.ts`. Metrics (stage 3): saving a key registers Pingo's webhook at MillionSend, with the events of `EMAIL_WEBHOOK_EVENTS` and a new `whsec_` secret of the connection (`application/service/email-webhook.service.ts`): the new webhook is created and stored first, then the previous one is deleted, best effort (a failure is logged with its id only; a disconnect deletes it the same way); a failed creation keeps the previous webhook and its secret and stores why in `webhook_error` (`POST /connection/webhook` registers it again), and a new webhook that cannot be stored is deleted again. Each registration logs `email_webhook_registered` with the account. `POST /api/webhooks/millionsend/:connectionId` (`infrastructure/route/email-webhook.routes.ts`, see `security.md`) is applied in the request by `ReceiveEmailWebhookUseCase`: Standard Webhooks signature (`util/standard-webhook-signature.ts`), the payload read by `application/dto/email-webhook-event.dto.ts`, what it changes decided by `domain/value-object/email-webhook-change.ts`, and `PrismaEmailWebhookEventsRepository.applyInternal` records the `webhook-id` and applies it in one transaction with guarded UPDATEs (a date is set once, a status only goes up: COMPLAINED > BOUNCED > FAILED/SUPPRESSED > DELIVERED > SENT; the first open and click win, `LEAST`, whatever order they come in; a click also opens 1 ms before it, a prefetched click takes both back and leaves `click_retracted_at`, so the click and its open arriving after the prefetch are skipped; the send job's SENT settlement only fills `provider_email_id`/`sent_at` once a webhook moved the recipient on; `last_event_at` is written at most every 30 s). A permanent bounce, a complaint and MillionSend's `recipient_suppressed` go to `email_suppression`; `quota.*` moves `quota_resets_at` forward; `deliverability.warning` is stored as the connection's `deliverability_alert` (never over an active pause), and `deliverability.paused` also pauses the connection (`deliverability_paused`) and its SENDING campaigns (`connection_paused`), unless the connection was resumed after it (`resumed_at`: a save or a test that finds it ACTIVE). An event about an e-mail no recipient has yet is answered 503 for 7 minutes, its `webhook-id` not recorded (the send job saves MillionSend's id right after its answer; MillionSend retries 5 s and 5 min later), then recorded as ignored (logged at debug). The daily task `emailWebhookEvents` deletes the delivery ids after 30 days. A campaign's counts and funnel come from ONE aggregate (`campaignTallies`: `count(*) FILTER` per status and per date reached) for the list and the detail; the rates are `domain/value-object/email-campaign-metrics.ts`. Open/click tracking is the sender domain's, at MillionSend (`GET`/`POST /connection/tracking`: `links` subdomain and its CNAME) | `millionsend_connector_auth`, `email_template`, `email_campaign`, `email_campaign_recipient`, `email_suppression`, `email_webhook_event` |
| `team` | invitations, account membership, role changes and ownership transfer | `account_membership`, `account_membership_feature`, `account_invite`, `account_invite_feature` |
| `platform` | operator-only feature preview and versioned changes with an audit record | `feature`, `account_feature`, `account_feature_change`, `platform_operator` |
| `auth` | sign-in / sign-up / Google / refresh / sign-out, password reset, e-mail verification PIN, profile and avatar, account deletion, JWT scopes, the local-only quick login (`dev.routes.ts` + `localOnlyMiddleware` + `IDevUserRepository`) | `password_reset_token`, `email_verification_pin`, `login_challenge`, `auth_session` |
| `user` | the user entity and port, the cached repository, the sign-up transaction (which creates `account` + `user` together) | `user` |
| `devices` | both types of device, as everybody reads them. `findById` only knows the unofficial ones, `findOfficial` the official ones, and only what serves both uses `findAny`. For the unofficial number: register, pairing (QR or code), connect, disconnect (pauses), unlink, webhook URLs, groups; the gateway port and its connector adapter. Every type: the device's own profile (name, number or username, about, photo in `device.avatar_key`, `GET /devices/:id/avatar`), read only when a user asks (`POST /devices/:id/profile-refresh` asks for the device's `device-profile` job; nothing refreshes it after a connection), through the port `IDeviceProfileSource` that `messaging`, `whatsapp-official` and `instagram` each register under `DI_TOKENS.DeviceProfileSource`. The notifier of Ações da IA is a row of `device` with `is_notifier` (one per account: `device_notifier_key`) that no tenant-scoped method finds, lists, renames or deletes: only `findNotifier`, `ensureNotifier`, `deleteNotifier` and the two `*NotifierInternal` reads know it, so it can never be used as a sending device; `conversations` leaves its chats out of every account-wide list | `device`, `device_whatsapp`, `device_webhook` |
| `conversations` | the inbox of every type, kept for good: chats, messages (in clear) with their reactions, and search, plus the read receipts. The dashboard's inbox (`POST /chats/list`, `GET /chats/summary`, `POST /chats/messages/search`) pages by keyset (`last_message_at, id`) and never reads the messages: the chat itself has the newest message and the unread count (only the trigger `message_sync_chat` writes them), and `waiting_since`/`answered_at` (the tab "waiting") and `has_post_messages`, which whoever inserts a row of `message` writes in the same transaction with `core/database/chat-activity.ts` (`recordChatActivity` after each row that was really inserted, `mergeChatActivity` when two chats become one; the connector has the same statement in `trackChat`: change both together). The search goes through indexes only: trigram on the contact's `contact_search_text`, on `phone.e164` and on the PHONE / IG_USERNAME identities (`messaging_identity_search_idx`) for a person, and on `search_fold(chat.name)` for a group (`chat_group_search_idx`), a person only from three characters (no trigram below that), and full-text (`simple`, prefixes) on `message_search_text(content)` for the words of the messages. It owns the files, which have no table: the file of a message is columns of the message itself (`media_status`, `media_key`, `media_attempts`, `media_next_at`; `GET /media/:id` takes the message's id). Whoever inserts a message with a file writes `media_status = 'PENDING'` (no trigger does), and the event that tells of it asks for the device's `media-store` job (`MediaJobs` in `infrastructure/job/media.job.ts`, key = the device), which claims the device's pending ones with `FOR UPDATE SKIP LOCKED` (4 a job, hidden 5 minutes by a lease in `media_next_at`) and copies each from its channel to the storage (`StoreMessageMediaUseCase`) in the message's own cycle; a copy that fails is FAILED, never tried again, and the file is then read live. The daily task `deletedFiles` deletes the file of a message that was deleted (`releaseDeletedInternal`: the row is cleared and the key deleted when no other message has it, since a message sent again shares the file of the one that failed). The photos are fetched by the same job, 4 a job and again after 7 days (the optional `IChannel.fetchAvatar`): a group's is the chat's, a person's is the contact's, asked only through a live chat of that device (its newest one per contact; one with no chat is marked and asked again once one is linked), each key with one owner, and the file it replaces is deleted by `FetchAvatarUseCase` after the owner has the new one; `GET /media/avatars/:chatId` and `GET /media/:id` answer a link of the storage that expires in minutes, or the file read live while it is not stored. An upload of `POST /media` has no row either: it is the file `uploads/<account>/<uuid>` (`uploadKey`; the account in the path is what makes it the account's, and an id that is not a UUID never reaches the storage), whose type, size and age the storage says (`IStorageProvider.stat`); it can be sent for 24 h, and only the bucket's own lifecycle rule deletes it, after 7 days (`infra/README.md`, "Media in S3"), and an account uploads at most `UPLOADS_PER_DAY` files a day, counted in the cache. A send with `media: { id }` copies the upload to the message's own file before the channel is asked (`SendChannelMessageUseCase`: `CopyObject` to `mediaKey(account, device, sha256(idempotencyKey + upload)[:32])`, so the same request copies to the same place), the message is saved with `media_status = 'STORED'` and that key, and a copy that no message kept is deleted when the send is refused (`isKeyUsed`). No trigger and no daily task deletes a file: deleting a device deletes its two folders (`deleteDeviceFiles` in `shared/util/stored-folders.ts`, after the commit and best-effort), and each use case that replaces a photo deletes the old file. It owns the channel port (`domain/provider/channel.interface.ts`: send, mark as read, find a send, open a file) and `ChannelRegistry`, the only place that picks a channel by the type of the device and refuses what `CHANNEL_CAPABILITIES` and `CHANNEL_MEDIA` (`@pingo/shared-types`) do not allow. The use cases of `application/use-case/channel-messages/` (send, find a send, mark as read, react, delete) are the one way the API and the MCP act on any device. `messaging`, `whatsapp-official` and `instagram` each implement it in `application/service/<channel>-channel.service.ts` over their own use cases and register it under `DI_TOKENS.Channel`. The connector, `whatsapp-official` and `instagram` write it; a reaction is never shown as a message: it is a row of `message` with `content_type = 'reaction'`, `content = {"reaction":{"emoji"}}` (empty when it removes one) and `target_wa_message_id` (the provider's id of its message; `reply_to_message_id` too when that one is stored), unique by `(chat_id, wa_message_id)` so a redelivery stores nothing. Nothing is replaced: a message shows, for each side of a private chat and for each member of a group, the newest of those rows (`occurred_at`, then `created_at`, then `id`), and one of ours counts only once the channel took it (status not PENDING, SENDING, FAILED or UNCERTAIN). `core/database/save-message-reaction.ts` writes it and adds the event `message.reaction` only when what people see changed (`tellReactionChange`); the read of a conversation and the connector (`shownReaction`) decide the same way: change them together. `message` is also the send queue of every channel: a send is a row of it from the moment it is accepted (`outgoing` is what was asked, `idempotency_key` + `request_hash` make a request the same one, unique by `(device_id, idempotency_key)`), so there is no outbox table. Two kinds of row are no message of the chat: a reaction (received or sent) and a delete for everyone that Pingo sends (`content_type` `reaction` / `revoke`). No read lists such a carrier, no search finds it, no preview shows it, no wait counts it as an answer and no read mark counts it; the live stream tells a reaction row only as `message.reaction` of its target (when it is stored, when its status changes and when its content does), and the `message.status` of one that Pingo sent carries `messageType`. Every new read of `message`, and every new notifier of one, leaves the carriers out with the shared predicate of `core/database/reaction-carrier.ts` (`NOT_A_CARRIER`, `notACarrier(alias)`), never a hand-written `content_type <> 'reaction'`. `outgoing` of a settled row is cleared after 30 days by the daily task `rawPayloads` (`core/service/background/daily.ts`) (a failed message can be sent again only while it has it). Why a message failed is `error_code` / `error_reason` / `error_details`, read by `domain/value-object/message-error.ts` (`MessageErrorDTO`, one list of reasons for every channel). A failed message is sent again as a **new** message under a new key (`ResendMessageUseCase`, `POST …/messages/:messageId/resend`, `IChannel.resend`): nothing sends a failed message again by itself. The two Meta channels send in the request itself with `application/service/send-now.ts` (save PENDING → ask Meta → save what it said; `FailedSendError` is 422 `META_REQUEST_FAILED` or 503 `META_UNAVAILABLE` and names the message); a send that a dead process left PENDING stays so until Meta's own status arrives by its webhook and moves it. A person chat points to its contact (`contacts`), where its name, photo and identifiers are read; a group's name and photo are its own. A chat is opened by number (`POST /chats`, "Nova conversa", through the optional `IChannel.startChat` of WhatsApp and official) and soft-deleted (`DELETE /chats/:id`, `chat.deleted_at`): every list, search and count (inbox, tabs, summary, public `listChats`, the waiting chats, the avatar fetch of the media job, a manual history sync) leaves a deleted chat out, and deleting is final: no lookup by id, JID or phone finds it, nor its messages or photo by id (only the webhooks of its old events read them: `findMessagesForRelay`), what the person sends to it is dropped (`inbound_dropped`, also for a live chat whose contact was deleted), and a send or start to its number or JID is a new chat (`release_deleted_chats` gives the old one's keys up). A chat, a group included, is with the account's user, an agent or nobody (`assignee_user_id` / `assignee_agent_id`, at most one: `chat_assignee_chk`): `AssignChatUseCase` (`PUT /chats/:id/assignee`) sets it, a message a person sends from the dashboard takes the chat for them (`application/service/take-chat.ts`), and an agent writes only in a chat that is its own or that it takes from nobody (`ClaimChatForAgentUseCase`, decided under the lock of the chat). No trigger watches those columns: the repository's writes tell `chat.updated` themselves. A message keeps the agent that sent it (`sent_by_agent_id`, no FK: the name and colour of a deleted one still show). Scheduled messages: a text held for a chat until its time, 5 minutes to 90 days ahead (`shared/util/schedule-window.ts`, the rule campaigns share), 20 waiting per chat at most (409 `SCHEDULED_MESSAGE_LIMIT_REACHED`, counted under an advisory lock of the chat). `POST`/`GET /chats/:id/scheduled-messages`, `PATCH`/`DELETE /scheduled-messages/:id`, session only. Each one has a `scheduled-message-send` job at its time (the port `IScheduledMessageQueue`, `infrastructure/provider/job-scheduled-message-queue.provider.ts`; key = the id and the time, so a new time asks for a new job and the old one does nothing; at boot the waiting ones are asked for once). `SendScheduledMessageUseCase` claims the row first (`claimed_at`, a 120 s lease, a conditional UPDATE: two workers never send the same one), sends through `SendChannelMessageUseCase` as the user who scheduled it, with the idempotency key `scheduled:<id>:<time>`, and settles it: SENT with its `message_id`, CANCELED when the chat is gone, FAILED with the refusal's `ErrorCode` in `error` (never retried by itself; it stays listed, translated for the reader, until it is rescheduled or canceled). The rules a row must keep are CHECKs and partial indexes of the migration `20270118000000_scheduled_messages` | `chat`, `message`, `scheduled_message` |
| `events` | the read side of the per-device event log: cursor, gaps and long poll. The connector writes it, and the API appends its own events to it (`core/database/append-device-event.ts`: the chats that wait, and what `whatsapp-official` and `instagram` receive). Also the dashboard's live stream (`GET /events/live`, Server-Sent Events): the triggers of the migration `live_events` tell `NOTIFY live_events` (ids only) whenever a message, a reaction, a file, a chat, a device or an e-mail campaign (`email_campaign.updated`, no device: the account's) changes, whoever wrote it; each replica listens on one connection (`PgLiveEventsListener`) and tells the streams of the account. It never replays: after a reconnection or `resync` the dashboard reads again | `device_event_stream`, `device_event` |
| `messaging` | the sends of the **unofficial** devices: admission to the send queue, which is `message` itself (a PENDING row with `outgoing`, `send_after`, `expires_at`, `is_first_contact`): one send use case for every surface (idempotency, recipient, first-contact limit), the resend of one that failed (never of an `UNCERTAIN` one) and the status. The connector claims the row, sends it, settles it and sets the pace | its sends in `message` |
| `replies` | the chats that wait for an answer: who waits (one SQL query for every type of device, over `chat` and `message`, with two flags per channel: whether only an open window counts, and whether notices are skipped), the event that calls an agent once for many of them, the reservation and the dismissal. What was done is three columns of the chat, each compared with `message.created_at`: announced up to `announced_at`, reserved until `reserved_until`, dismissed up to `dismissed_at`. So `created_at` is when the message was stored, with its chat locked, and never when its transaction began: every insert of a `message` writes it (`core/database/stored-at.ts`; the connector's `insertMessage`). A change that writes several chats locks them in the order of their ids first, as every merge does, so it cannot deadlock with whoever stores a message. Its rules are in `IRepliesRepository` | the columns `announced_at`, `reserved_until` and `dismissed_at` of `chat` |
| `whatsapp-official` | Meta's Cloud API, from end to end: credentials and health, the signed webhook (applied in the request itself, before the 200: no saved body, no queue; only a failure that may pass, by `isTransientError` of `shared/error`, answers 5xx so Meta sends it again, and an item that would fail the same way every time is logged, reported and skipped; each number is looked up, and its device marked, once per batch; a status or a change of id that came before what it is about is tried again in memory by `shared/util/retry-later`, once per item however often Meta delivers it), who is on the other side, the 24 h window, its sends (synchronous: `SendOfficialMessageUseCase` saves the message, asks Meta in the request and saves the answer, through `IOfficialSendsRepository`; no queue, no retry, a resend is a new message), media (a file uploaded to Meta has no row: `POST /media` answers Meta's id signed for the device, `officialMediaRef`, and a send takes only an id with that device's signature) and templates (imported in the request by `POST /official/templates/sync`, and in the background when Meta's template webhook arrives) | `whatsapp_official_account`, `device_whatsapp_official`, `message_template`, its sends in `message` |
| `instagram` | Instagram professional accounts, from end to end: the token (sealed per device) and its health, the signed webhook (applied in the request itself, as in `whatsapp-official`; the profile of who wrote is asked of Meta after the message is saved, and never waited for; what a comment or a mention asks of Meta goes last in the batch, for 5 s at most), the person (`igsid`) and its profile photo (fetched by the `media-store` job: `InstagramChannel.fetchAvatar`), the 24 h window of the Direct, its sends (synchronous, as in `whatsapp-official`, through `IInstagramSendsRepository`; a ❤ reaction is a carrier row; Meta's send answers with one id and the echo comes with another, so an echo is the send that already has its `mid`, or else the oldest send of the chat with the same content that no echo claimed yet, which takes that `mid`, whether Meta answered the send or not), edits, reactions, and the comments and mentions with their answers. A comment or a mention is a message of the chat of who wrote it (by @username; a chat with only the username merges into the direct-message one), and nothing else: the interaction's id is that message's id, its `wa_message_id` is `comment:<id>` / `mention:<id>` / `mention:media:<mediaId>`, `sender_jid` is the author's id and `content.instagram.post` has the rest; one that Meta does not say who wrote is not kept. An answer is an OUTBOUND message that names it in `reply_to_message_id` (a `comment` in public, a `text` in private, with its `idempotency_key`): saved PENDING before Meta is asked, then SERVER_ACK (public, with Meta's comment id) or DELIVERY_ACK (private, in the chat of the person), or FAILED; one private answer that did not fail per comment, decided under the lock of the comment's chat (`PrismaInstagramInteractionsRepository`) | `device_instagram`, its comments, mentions, answers and sends in `message` |
| `webhooks` | outbound delivery to the customer's URLs: fan-out from the event log, HMAC-SHA256 signature, durable retries in Postgres (a lease per URL, in order), failed deliveries and resend | `webhook_delivery` |
| `oauth` | the OAuth 2.1 authorization server of the MCP connection, and what the MCP URL publishes as a protected resource. It is its own module because it is neither a token the user types (`account`) nor a session (`auth`), and `public-api` owns no model: `public-api` only asks it who an access token is. At the root of the API, outside `/api` and with no cookie (`oauthProtocolRoutes`, mounted in `core/http/app.ts` before CORS, the body parsers and CSRF): `/.well-known/oauth-authorization-server` (RFC 8414), `/.well-known/oauth-protected-resource/api/mcp[/a/:agentKey]` (RFC 9728), `GET /oauth/authorize`, `POST /oauth/token`, `POST /oauth/register` (RFC 7591). Under `/api/oauth`, with the session and CSRF: the consent (`/consent/preview`, `/consent`) and the account's authorizations (`/grants`). Only public clients, PKCE S256, an exact redirect URI (any port on loopback), a required `resource` that must be one of the two MCP URLs, and one agent per authorization. A client is a registration (`mcp_…`) or an https URL of a metadata document, cached in its row for an hour. Codes (`pgc_`, 60 s, single use), access tokens (`pga_`, 1 h) and refresh tokens (`pgr_`, 30 days, rotated on every use; a used one presented again revokes the authorization) are opaque and stored as SHA-256 hashes. `AuthenticateAccessTokenUseCase` is what the MCP guard of `public-api` calls: it reads the database on every request, so a revocation is immediate | `oauth_client`, `oauth_code`, `oauth_grant`, `oauth_token` |
| `public-api` | the token surfaces: REST (`/api/v1/*`, one set of routes per resource for every type of device: devices, chats, messages, reactions, media, templates, interactions, agents) and MCP: `/api/mcp/a/:agentKey` connects as an agent and filters tools through `application/service/tool-features.ts`; `/api/mcp` names no agent and offers permitted read tools. One `pgo_` guard (`/api/mcp` takes an OAuth access token of `oauth` too, through `mcpAuthMiddleware`, which answers every 401 with the `WWW-Authenticate` challenge of RFC 9728; a token of an authorization is its one agent at either URL), `requireDevice` (the device of the path, and the channel's feature a route needs), per-token rate limit and public DTOs. The MCP tools are of two kinds: the reads (`application/service/*-tools.service.ts`, one list per area) and the writes, each an `AgentAction` of `application/action/` that `toTool` serves through the agent's policy (`RunAgentActionUseCase` of `ai-actions`): at once, waiting for the user or refused, and always a line of the history. A tool has the name the catalog of `@pingo/shared-types` gives its action (`AI_ACTION_KINDS[].tools`); `mcp-handler.spec.ts` holds the two together and refuses a name used twice. `infrastructure/provider` also implements the four ports of `ai-actions` (`IAgentWorkGateway`, `IAgentActionCatalog`, `IActionWebhookSender`, `INoticeChannel`; §7) | none |

A new model belongs to exactly one module, and goes in that module's block of
`schema.prisma`.

**Migrations.** An applied migration is never edited or regenerated, and that includes
the baseline (`20270109000000_baseline`). `prisma migrate deploy` runs on every local start
(`yarn db:prepare`) and on every production boot, and it never re-runs a file it has
already applied. An edited one would leave existing databases silently out of date. Every
schema change is a new migration (`yarn db:migrate --name <name>`). A rule Prisma cannot
express, such as a CHECK (`api_token_scopes_chk`) or a partial unique
index, is written by hand in a migration created with `--create-only`. (The baseline was replaced
once, for the official WhatsApp, with every database emptied: `infra/RUNBOOK.md`.) A `///` note in
`schema.prisma` records it, because no later diff will recreate it.

## 10. Comments

**Code speaks for itself.** A comment exists only if it answers "yes" to one of:

1. Does it explain a complex business rule the code can't show by itself?
2. Does it warn about a security risk, a race, or an incident that already happened?
3. Does it state a contract the signature can't carry (a system-triggered port method
   that has no tenant, a registration that must be a singleton)?

When it exists, it is short, in English, and next to the line it explains. Don't write
JSDoc that restates a signature, narration of the next line, banners, history ("this
used to..."), or paths that no longer exist. A behavior that only a comment described
(e.g. "idempotent: doesn't fail if already deleted") becomes a spec, not a comment.
Older files have more comments than this. Trim them when you change the code they
describe, never as a separate sweep inside a feature (R27). See `B-L2`.

## 11. Named exceptions

The standard has no implicit exception. These exist today. Don't copy them:

| Exception | Why it exists | Leaves when |
|---|---|---|
| `google-sign-in.use-case.ts` imports `google-auth-library` | the Google token check was never put behind a port | the sign-in is next changed: move it to an adapter |
| `core/http/middlewares/rate-limit-store.ts` imports `ioredis` | `express-rate-limit` needs its own Redis client, outside the cache port | permanent |
| `core/http/middlewares/auth.middleware.ts` imports the `user` port and the JWT scopes of `auth` | the session guard is chassis, but it needs the user row and the scope names | a port in `shared/provider` covers both |
| `core/database/prisma/repositories/index.ts` re-exports a module's repository | a leftover from the layer-first tree; nothing imports it | it is deleted |
| `webhooks/domain/entity/webhook-event.ts` has no `.entity.ts` suffix | it holds payload types, not an entity class | it becomes a class |

## 12. Where do I put X? (cheat sheet)

`<m>` is a module (`modules/<m>`).

| Creating... | Goes in |
|---|---|
| entity | `<m>/domain/entity/<x>.entity.ts` |
| status union or pure rule | `<m>/domain/value-object/<x>.ts` |
| repository port | `<m>/domain/repository/<x>-repository.interface.ts` |
| port for a product-specific service | `<m>/domain/provider/<x>.interface.ts` |
| port any module may use | `shared/provider/<x>-provider.interface.ts` |
| use case | `<m>/application/use-case/<feature>/<action>-<x>.use-case.ts` |
| logic shared by use cases | `<m>/application/service/` |
| domain event subscriber | `<m>/application/listener/register-<x>-listeners.ts`, wired in `gateway-boot.ts` |
| Zod input/output | `<m>/application/dto/<x>.dto.ts` |
| shape the web also reads | `packages/shared-types/src/` (then `yarn shared:build`) |
| controller / route | `<m>/infrastructure/{controller,route}/` |
| Prisma repository | `<m>/infrastructure/repository/prisma-<x>.repository.ts` |
| cache in front of a repository | `<m>/infrastructure/repository/cached-<x>.repository.ts` |
| adapter for a service one module owns | `<m>/infrastructure/provider/` |
| generic adapter (Redis, S3, mail...) | `core/provider/<kind>/` |
| periodic work | `<m>/infrastructure/job/<x>.job.ts` |
| a new area | `modules/<name>/` + `<name>.module.ts`, called by the container |
| helper with a business name | `<owner>/util/` |
| generic helper | `shared/util/` |
| middleware for any route | `core/http/middlewares/` |
| middleware for one module's surface | `<m>/infrastructure/middleware/` |
| env var | `core/config/schema/<concern>.schema.ts` + `apps/api/.env.example` + `infra/.env.prod.example` (`env-example.spec.ts` fails otherwise) |
| error code | `packages/shared-types/src/error-codes.ts` + the 3 locales in `shared/i18n/locales` |
| test factory, in-memory repository, fake | `<owner>/test/` |
| cross-module mock | `src/test/mocks/` |
| seed or local database tooling | `apps/api/prisma/` |

## Account boundaries and background work

- Resolve identity and active membership on each dashboard request. Scope writes and reads to
  the active account. The original account on a user row cannot authorize an assignment.
  Lock the target membership for assignments. Removal releases open work in the same transaction.
- Use `packages/shared-types/src/features.ts` as the key and dependency catalog. Check the account
  and seat intersection before resolving children. Guard channel ingestion at account level,
  including background workers. Check the creator again for personal scheduled messages.
- Add an explicit MCP rule for each new tool. Apply it to discovery and execution. Aggregations
  without per-channel filtering require all channels they can expose. Check OAuth grants against
  current membership. Keep token values, codes and job payloads out of logs.
- Share only concurrent loads for the same cache provider and key. Evict after writes. The in-process
  guard cannot synchronize independent replicas. Never use this cache as the authority on membership.
- Keep deal history in the transaction that changes the deal. Record media cleanup intent before
  removing references. Check remaining references before external deletion. Retry only operations
  with known outcomes or an idempotency key. Check queue age, delay, attempt and final outcome.
