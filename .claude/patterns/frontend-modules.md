# Frontend Structure — Where Every File Goes (Authority)

> The single source of truth for **where** a file lives in `apps/web/src` and what it may
> import. `frontend.md` owns **how** code is written. When the two disagree on a path, this doc
> wins. The rules describe the tree as it is; a place that breaks one is named as an exception
> (§ 3.1), and the list may only shrink.
>
> What checks them: ESLint (`no-restricted-imports` in `apps/web/.eslintrc.cjs`: the layers inside
> a module — it is set to `warn`, and `yarn lint` runs with `--max-warnings 0`, so it blocks), the
> edit-time hook `.claude/hooks/post-edit-frontend.sh` (`F-H25`, `F-H26`, `F-H29`, `F-C1`) and code
> review (`F-H24`–`F-H27`, `F-H29`). Vitest checks shared UI imports and catalog translations in `src/test/module-boundaries.spec.ts`.

## 1. Top level

```
apps/web/src/
  main.tsx         boots the app (fonts, i18n, error reporter, stale-chunk listener, text size), nothing else
  app/             what joins modules: App, provider tree, router and guards, theme composition
  components/ui/   the vendored Chakra v3 snippets, not product code
  modules/         what Pingo does: one module per area, all at the same level
  core/            the chassis: http, query, di (composition root), error type
  shared/          what everyone uses: the design system, the app shell, generic hooks, i18n, helpers
  test/            render helper, API factories (`factories.ts`) and Vitest setup
```

Five questions decide where a file lives, in this order:

1. Is it the assembly of a Chakra v3 compound component (Dialog, Menu, Field...)? → `components/ui/`
2. Is it a rule, screen or data of the product? → `modules/<owner>/`
3. Does it join several modules (provider tree, routes, guards)? → `app/`
4. Does it make the app run without knowing the product (HTTP, query client, registry)? → `core/`
5. Is it reused by two or more modules, or part of the shell around them? → `shared/`

The folders of each area (add one only when none of these fits):

| Area | Folders |
|---|---|
| `app/` | `App.tsx`, `providers`, `router` (with `guards/`), `theme` |
| `core/` | `di`, `errors`, `http`, `query` |
| `shared/` | `components`, `constants`, `contexts`, `hooks`, `i18n`, `lib`, `types`, `utils` (plus `appVersion.ts`) |
| `shared/components/` | `ui`, `forms`, `chat`, `layout`, `skeletons`, `animations`, `icons` |

`shared/components/ui` is the design system and `shared/components/forms` holds the fields; both
render in the styleguide page (§ 2.4). `shared/components/chat` is the message bubble of every kind
(`ChatBubble` and its parts, `resolveBubbleKind`, and the actions beside it: `MessageActionBar`,
`ReactionPicker`, `ReplyChip`), drawn from the `ChatMessageDTO` of
`@pingo/shared-types`: the inbox, the sandbox and the template preview all show it, so it is shared
from the start. It imports no module: what only a module knows (a file's URL, the text of an error
reason, a retry) comes in as a prop. `app/layout` owns navigation, the session menu, the shell and its loading state.
Keep the reusable `ShellFrame` in `shared/components/layout`. Pass language changes to
`LanguageSelector` as a callback. `shared/components/icons` is the
only icon source for product code. `shared/lib/error-reporter.ts` is the only file that imports the
Bugsnag SDK. `shared/lib/motion` is the motion layer and the only place that imports
GSAP (`gsapRuntime.ts`, imported by its own path so GSAP stays out of the entry chunk; ESLint refuses it elsewhere). The look itself (palettes, semantic tokens, text styles, recipes) lives in
`packages/theme`; `app/theme` only composes it.

Keep code module-local until a second call site appears; then promote it to `shared/`.

## 2. The module

### 2.1 The flow

```
presentation/pages        one file per route: reads params, calls hooks, composes components
presentation/components   draws; receives data by props, or owns the hook of its own section
presentation/context      a provider that shares session or UI state (never server data)
        │
application/query         resource queries, mutations, cancellation and cache invalidation
presentation/hooks        page interactions and UI-only state
presentation/utils        pure helpers of the module's screens
        │
core/di/repositories      the registry: the only way to reach a repository
        │
infrastructure/repositories   HTTP, implements the domain contract
        │
domain/entities           types: aliases of the DTOs in @pingo/shared-types
domain/repositories       the repository contract
```

Value imports only point down (an `import type` is erased and may go either way):

- **`domain` is pure**: no React, no Chakra, no Axios, no other layer. It may use
  `@pingo/shared-types`, Zod, and pure helpers of `shared` (`auth/domain/schemas.ts` reads
  `shared/i18n` and `shared/utils`).
- **`infrastructure`** sees `domain` (types only), `core/http`, `core/errors`, `shared/constants`
  and `shared/utils`.
- **`presentation` never imports `infrastructure`** (`F-H26`). New resource hooks read `core/di` in
  `application`. Older modules still use `presentation/hooks` during adoption. `AuthProvider`
  (`auth/presentation/context`) also reads the registry: it owns the session, which is React
  state and not a TanStack query.
- A page or component never imports `core/http/httpClient` (`F-C1`).

Follow Contacts for paginated queries. Use a stable filter key, pass the cancellation signal to
the HTTP repository and ask for the total on the first page only. Keep successful pages on a later
error. `LoadMoreFooter` suspends automatic loading until retry. `DataTable` windows flat lists
above 100 rows when `virtualize` is enabled. Use stable resource IDs for selection.

ProtectedRoute supplies the effective seat. Gate requests and actions separately. For example,
`useTagOptions` allows selection on a contact while `useFeature("TAGS")` controls management.
The API checks each operation independently. Use `@pingo/theme/motion` for curves and durations
and honor reduced motion. Cover loading, empty, failure, retry and keyboard interaction in the
component spec. Keep all feature names in the three settings locales.

### 2.2 The skeleton

```
modules/<module>/
  index.ts                       the public API: named exports only, never `export *` (F-H24)
  domain/entities/
  domain/repositories/
  infrastructure/repositories/
  presentation/pages/
  presentation/components/
  presentation/hooks/
```

Optional, each only when its trigger happens:

| Path | Exists only when... | Today |
|---|---|---|
| `domain/schemas.ts` | the module validates a form with Zod | `auth` |
| `presentation/context/` | a provider shares session or UI state; the definition and the provider live together (`F-H27`) | `auth`, `conversations` (the inbox's pending sends) |
| `presentation/utils/` | a pure helper has a business name | `account`, `activity`, `auth`, `contacts`, `conversations`, `devices`, `email-marketing`, `instagram`, `messaging`, `official`, `pipeline`, `templates`, `webhooks` |

A module may have **only `presentation/`** when it owns no data and has no repository: `settings`
(the Configurações screen, over the session that `auth` owns and the WhatsApp notices that
`ai-actions` owns) and `activity` (the timeline of a contact and of a deal: their modules read it). If it starts to own data, it gets `domain/`
and `infrastructure/` first.

Folders are plural, as above. No module `routes.tsx` (routes live in `app/router/AppRouter.tsx`), no
`__tests__/`, no loose files in `presentation/`. A spec sits next to the file it tests; Playwright
specs live in `apps/web/e2e/` (`e2e.md`).

### 2.3 Names

A module takes the name of the API module when it is the same area: `auth`, `account`, `devices`,
`conversations`, `messaging`, `instagram`, `contacts` (its contacts and their tags), `email-marketing` (the MillionSend connection, the e-mail templates and the campaigns), `pipeline` (the groups of origins, their stages and the deals), `custom-fields` (the templates of custom fields and the answers of a contact or a deal; its one page is the editor of a template, `/settings/custom-fields/:templateId`, opened from the list Configurações draws), `ai-actions` (the AI agents and their policies, what they did and what waits for the user), `activity` (the text of every event of the account's log and its timeline). `official`, `templates`, `settings` and `development` exist only in the web. The URL does not follow the module
name (`/templates` is `templates`, `/email-marketing` is `email-marketing`, `/pipeline` is `pipeline`, `/inbox` is `conversations`, `/api` and `/oauth/consent` are `account`: the tokens and the OAuth authorizations are the two ways a system connects, `/ai-actions` is `ai-actions`, `/settings` is `settings`); `ROUTE_PATHS` is the
authority.

### 2.4 `modules/development` (never ships)

It holds what exists only in local development: the styleguide page (`/dev/styleguide`) and the dev
quick login of the sign-in page. Three rules keep it out of production:

- It is reached **only** through a lazy `import()` behind a build-time flag: `import.meta.env.DEV`
  for the styleguide route in `AppRouter.tsx` (e2e needs it), and `import.meta.env.MODE ===
  "development"` for the quick login in `SignInPage.tsx` (with `VITE_DEV_QUICK_LOGIN=false` as the
  off switch the e2e server uses).
- It has its own composition point, `modules/development/di.ts`, and its own query keys: nothing of
  it goes into `core/di` or `core/query/queryKeys.ts`, because those ship.
- The Vite plugin `pingo:dev-only-modules-excluded` fails a production build that bundles any of its
  files. CI runs that build on every PR.

## 3. How modules meet

- **Only through `index.ts`** (`F-H25`). Export only what another module or `app/` reads. Inside a
  module, never import its own `index.ts`: use the full path (`@/modules/<name>/...`).
- **`app/` reads pages directly**: `AppRouter.tsx` loads each page file with `lazyWithRetry()`, so
  the route chunk holds one page and not the whole barrel. `AppProviders.tsx` mounts `AuthProvider`.
- **`core/di/repositories.ts` is the composition root**: the one file outside a module that imports
  its `domain/repositories` and `infrastructure/repositories`. Nothing else in `core` imports a
  module or `app`.
- **`domain` and `infrastructure` never import another module.** Only `presentation` does.
- **From `app/`, a module imports only the router helpers**: `RoutePaths` (and `lazyWithRetry`, in
  `SignInPage`).
- **`shared` imports no module and no `app/` file**, except the list below. `core` and `shared` may
  use each other for generic pieces (`AppError`, `useErrorHandler`, `useNotify`, i18n, storage
  keys, the live stream: `shared/contexts/LiveEventsProvider` opens `core/http/eventStream`);
  keep those imports acyclic, file by file.
- **`components/ui` is a leaf**: it imports only `app/theme` (in `provider.tsx`) and the shared
  icons (in `toaster.tsx` and `menu.tsx`).
- **No cycle between modules.** When A must show something of B and B already depends on A,
  pass it as a prop or compose both in `app/`: the device's Sandbox tab is `messaging`'s
  `DeviceSandbox`, which `AppRouter` hands to `DeviceDetailPage` as `renderSandbox`. A hook may read
  another module's repository from `core/di` when it is the only owner of that query key (`templates`
  reads `repositories.official`; the Sandbox sends a template through `repositories.official`).
- **The modules of the devices go one way**: `official` ← `devices` ← `instagram` ← `templates` ← `messaging` ←
  `conversations` (each one may use any of the ones before it), and `account` → `ai-actions` (a token chooses its agents with `useAgentsList`).
- **`conversations` → `ai-actions`** and **`pipeline` → `ai-actions`**: a chat and a deal are handed to
  one of the account's agents, read with `useAgentsList` (the chat's header; the board's filter and the
  deal modal). `ai-actions` imports only `devices`.
- **`contacts` and `pipeline` → `activity` → `ai-actions`**: each reads its own history and hands the
  query to `ActivityTimeline`, which writes the text of every event (`activityText`, namespace
  `activity`) and opens the agent's action a line came from (`useAiAction`, `AiActionModal`). A new
  type of event gets its text there, in the three languages; its spec fails without one.
- **An action has a link**: `/ai-actions?action=<id>` opens its modal over the tab of the URL
  (`AiActionsPage` puts the id there when a line opens it and takes it out when the modal closes; an
  id that cannot be read is said in a toast and leaves the URL). A screen that already draws
  `AiActionModal` over itself (a history) keeps doing so; one that cannot links there.
- **`settings` → `ai-actions` → `devices`**: the Aprovações tab of Configurações (`ApprovalsPanel`) is
  drawn by `settings` over the notices' hooks of the `ai-actions` barrel (`useAiNoticeSettings` and
  its mutations, `useAiNotifierPairing`, `useAiNoticePreview`): the data is of `/ai/notifications`, so
  its entity, repository and hooks live in `ai-actions`. The notifier is no device, but it is paired
  like one: `ai-actions` gives its own connect and QR routes to the devices' `useQrPairingSession`
  (a `QrPairingSource`), and `settings` draws the devices' `QrPairingStep`. Neither `devices` nor
  `ai-actions` imports `settings`, and `devices` never imports `ai-actions`.
- **`settings` → `webhooks` → `pipeline`**: the Webhooks tab of Configurações draws the panel of
  `webhooks` (the account's URLs, `/account-webhooks`), whose form lists the origins with
  `usePipelineGroups`. The names of the events are the namespace `webhooks` (`events.<type>`): the
  catalogue of `/api/reference?surface=events` (`account`) and what an agent hears (`ai-actions`) read
  them too, both forms through `EventTypesField` (`shared/components/forms`). A new type gets its name there.
- **`contacts`, `pipeline` and `settings` → `custom-fields`**: the contact and deal forms show the
  fields of their linked templates, and Settings holds the template editor; `custom-fields` imports
  none of them.
- **`email-marketing` → `contacts`**: the campaign wizard picks its audience with the contacts
  list's own hooks (`useContactsList`, `useTags` from the `contacts` barrel); `contacts` never
  imports `email-marketing`.
- **`pipeline` → `contacts`**: a group and a stage show their color with the contacts' `TagDot` and
  pick it with `TagColorPicker` (the same eight colors as a tag); `contacts` never imports `pipeline`.

### 3.1 Named exceptions

They exist today. Do not copy them, and do not add to the list:

| Where | What it breaks |
|---|---|
| `auth/presentation/pages/SignInPage.tsx` | reaches into `modules/development` past its barrel: the lazy `import()` of § 2.4 |

### 3.2 The three types of device

A device is `WHATSAPP` (unofficial), `WHATSAPP_OFFICIAL` (Meta's Cloud API) or `INSTAGRAM` (an
Instagram professional account, through Meta's Graph API):

- **What each type can do is in one map**, `DEVICE_CAPABILITIES`
  (`devices/presentation/utils/deviceCapabilities.ts`), with `devicePhase()` and `canSendNow()`. Ask
  it instead of comparing `type`. Only two things compare it: code that needs the fields of one
  type, which narrows the union once at its root (`DeviceDetailPage`, `ChatConversation`, the create
  flow's form, `deviceDisplay`, `deviceAlerts`); a repository that picks
  the route (`HttpDeviceRepository`, `HttpConversationRepository`). A behaviour
  that is not a field of the type (can it send, does it upload, which webhooks) goes in the map.
- **`devices`** owns every type: registration, credentials, webhooks and deletion. The setup
  checklist and the credentials panel are shared (`SetupChecklist`, `DeviceCredentialsPanel`): a
  token is only ever renewed by a new login with Facebook, with the login of the device's channel.
- **`official`** is a leaf. It owns the template send of the inbox (`POST /official/devices/:id/messages`),
  the upload of files to Meta, what a send's outcome means (`withOneRetry`, `hadNoAnswer`, `provesNotSent`,
  `isMessageGone`) and the texts of Meta's errors (`messageErrorText`, `accountErrorText`; namespace
  `official`). The status of a send is followed by `messaging` (`useSentMessages`).
- **`instagram`** owns the Instagram calls (`HttpInstagramRepository`: the state of comments and
  mentions, the pictures of posts; its sends go through the dashboard's single send) and the reply and hide mutations (`useReplyInteraction`,
  `useHideInteraction`; namespace `instagram`). There is no comments page: a comment, a mention or a
  share is a message, and the inbox's conversation (`conversations`: `MessageRow`, `InteractionActions`,
  `ConversationComposer`) draws it as a card and answers it from the composer, in public or in the Direct.
- **`templates`** owns the page, the import and `TemplatePicker`, which the inbox and the Sandbox tab use.
- **`shared/components/ui/DeviceTypeIcon`** is the only icon of a type. It always has a name, and its
  seal means "official API", never Meta's verification of the business.

## 4. Requests, loading and effects

| Need | Where | Rule |
|---|---|---|
| Query, mutation, cache | `presentation/hooks` (or `shared/hooks` when truly cross-module) | `F-H29`: never inline in a page, component or context |
| Live updates | `useLiveEvents` (`shared/hooks`) inside a `presentation/hooks` hook | one stream per session (`LiveEventsProvider`); never a second `EventSource`, never `refetchInterval` for what the stream already says (the only poll is the provider's fallback while the stream is down, through `onResync`); `usePageReturn` (`shared/hooks`) to catch up when the user comes back to the page |
| Query keys | `core/query/queryKeys.ts` | no literal key arrays (`F-H2`, `F-H21`); `development` is the one exception (§ 2.4) |
| Loading | `shared/components/skeletons` | no page-level `<Spinner>` (`F-H8`); a `size="xs"`/`"sm"` spinner may mark one busy item |
| Entrance animation | `shared/components` (`PageTransition`, `PageHeader`, `SectionCard`, `EmptyState`) | a module gets it by using these; anything else goes through `shared/lib/motion` (the only place that imports GSAP) |
| Ambient animation | `keyframes` in `app/theme/index.ts` | a loop means a live or pending state (`livePulse`, `statusBlink`) |
| Web storage | `STORAGE_KEYS` in `shared/constants/storageKeys.ts` | no literal key in a module; a preference that survives sign-out is listed in `DEVICE_PREFERENCE_KEYS` |
| Asset shared by the app | `apps/web/assets/`, through the `@assets` alias | Vite fingerprints it. `apps/web/public/` is only for a URL that must not change (see `frontend.md` § Styling System) |

## 5. A `.tsx` file

- One exported component per file, named like the file. A private subcomponent only when it is
  small and used only there (`Step` in `OfficialSetupChecklist.tsx`). The exceptions are the
  snippets in `components/ui`, the brand icons, and the dev-only `DevQuickLoginPanel.tsx` (it also
  exports `DevBadge`).
- Usual order: imports → `<Name>Props` → component → pure helpers. **Named exports only**; a lazy page
  maps its name (`import(...).then((m) => ({ default: m.DevicesListPage }))`).
- No request and no business rule in the component body: they go to a hook.
- Styles come from tokens: semantic colors, `textStyle`, recipe `variant`/`size`. No hex.
- Every reusable piece is one `shared/components` component with variants, shown in the styleguide
  page; a module never copies it (`F-H33`).
- When a file grows past about 300 lines, split it by responsibility (a hook for state and effects,
  a component per visual block) the next time you change it. `StyleguidePage.tsx` is above that
  today.

## 6. Comments

The code speaks for itself. A new comment explains what the code cannot show (a business rule, a
workaround for a library or browser, a security constraint), in English and as short as possible.
No roadmap, step or PR history.
