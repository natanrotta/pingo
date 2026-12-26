import type { InboxQueryDTO } from "@pingo/shared-types";

export const queryKeys = {
  devices: {
    all: ["devices"] as const,
    list: () => [...queryKeys.devices.all, "list"] as const,
    detail: (id: string) => [...queryKeys.devices.all, "detail", id] as const,
    /** Each try to connect has its own: it must not see the answers of another. */
    qr: (id: string, attempt?: number) =>
      attempt === undefined
        ? ([...queryKeys.devices.all, "qr", id] as const)
        : ([...queryKeys.devices.all, "qr", id, attempt] as const),
    groups: (id: string) => [...queryKeys.devices.all, "groups", id] as const,
    webhookDeliveries: (id: string) =>
      [...queryKeys.devices.all, "webhook-deliveries", id] as const,
    officialSetup: () => [...queryKeys.devices.all, "official-setup"] as const,
    instagramSetup: () =>
      [...queryKeys.devices.all, "instagram-setup"] as const,
    /** The imports of the history that are queued or running, of the account. */
    activeHistorySyncs: () =>
      [...queryKeys.devices.all, "history-syncs", "active"] as const,
  },
  instagram: {
    all: ["instagram"] as const,
    /** Every read of comments and mentions, whatever the ids. */
    allInteractions: () =>
      [...queryKeys.instagram.all, "interactions"] as const,
    /** The comments and mentions of the messages on screen. */
    interactions: (deviceId: string, ids: readonly string[]) =>
      [...queryKeys.instagram.allInteractions(), deviceId, ...ids] as const,
    /** The picture of a post, or of what a message shares. */
    preview: (deviceId: string, kind: "post" | "message", id: string) =>
      [...queryKeys.instagram.all, "preview", deviceId, kind, id] as const,
  },
  templates: {
    all: ["templates"] as const,
    /** The templates of a device and its newest import. */
    list: (deviceId: string) =>
      [...queryKeys.templates.all, "list", deviceId] as const,
    /** The templates of every official device, or of the WABA of one, with
     *  their sends and the newest import. */
    account: (deviceId: string | null) =>
      [...queryKeys.templates.all, "account", deviceId ?? "all"] as const,
  },
  bulkOperations: ["bulk-operations"] as const,
  contacts: {
    all: ["contacts"] as const,
    /** Every list, whatever its filter. */
    lists: () => [...queryKeys.contacts.all, "list"] as const,
    /** Every single contact read on its own (a chat's header). */
    details: () => [...queryKeys.contacts.all, "detail"] as const,
    /** One contact, as a chat's header shows it. */
    detail: (id: string) => [...queryKeys.contacts.details(), id] as const,
    /** What happened to it: under it, so a save reads it again. */
    history: (id: string, kind: string | null) =>
      [...queryKeys.contacts.detail(id), "history", kind ?? "all"] as const,
    /** The campaign e-mails it was sent (`contacts` owns this read). */
    emails: (id: string) =>
      [...queryKeys.contacts.detail(id), "emails"] as const,
    /** One list, a page at a time. The tags are sorted by the caller, so the
     *  same choice is the same list. */
    list: (filter: {
      search: string;
      tagIds: readonly string[];
      tagMatch: string;
      email: string;
      createdFrom: string | null;
      createdTo: string | null;
      campaigns: {
        participated: readonly string[];
        notParticipated: readonly string[];
      };
    }) =>
      [
        ...queryKeys.contacts.lists(),
        filter.search,
        filter.tagIds.join(","),
        filter.tagMatch,
        filter.email,
        filter.createdFrom ?? "",
        filter.createdTo ?? "",
        filter.campaigns.participated.join(","),
        filter.campaigns.notParticipated.join(","),
      ] as const,
    /** The e-mail campaigns a contact can be filtered by (`contacts` owns
     *  this read of the campaigns: their id, name and status only). */
    campaignOptions: () =>
      [...queryKeys.contacts.all, "campaign-options"] as const,
  },
  contactImports: {
    all: ["contact-imports"] as const,
    /** The import the widget follows: the one running, or the one that just
     *  ended while it watched. */
    current: () => [...queryKeys.contactImports.all, "current"] as const,
    /** The history, a page at a time. */
    history: () => [...queryKeys.contactImports.all, "history"] as const,
  },
  tags: {
    all: ["tags"] as const,
    /** Every tag of the account, with its count of contacts. */
    list: () => [...queryKeys.tags.all, "list"] as const,
    /** A picker's pages, by its search. */
    page: (search: string) => [...queryKeys.tags.all, "page", search] as const,
  },
  customFields: {
    all: ["custom-fields"] as const,
    /** Every template of the account, by name. */
    templates: () => [...queryKeys.customFields.all, "templates"] as const,
    /** One template with how much it is used. Not under the list: a save
     *  leaves the open editor alone. */
    template: (id: string) =>
      [...queryKeys.customFields.all, "template", id] as const,
    /** The same, while its last version goes to the records that have it. */
    progress: (id: string) =>
      [...queryKeys.customFields.all, "progress", id] as const,
    records: () => [...queryKeys.customFields.all, "record"] as const,
    /** What a contact or a deal answered. */
    record: (kind: "contact" | "deal", id: string) =>
      [...queryKeys.customFields.records(), kind, id] as const,
  },
  pipeline: {
    all: ["pipeline"] as const,
    /** The groups with their origins and counts (the selector). */
    groups: () => [...queryKeys.pipeline.all, "groups"] as const,
    details: () => [...queryKeys.pipeline.all, "detail"] as const,
    /** One origin with its group and stages. */
    detail: (id: string) => [...queryKeys.pipeline.details(), id] as const,
    /** Everything about an origin's deals: its board counts and columns. */
    deals: (pipelineId: string) =>
      [...queryKeys.pipeline.all, "deals", pipelineId] as const,
    board: (pipelineId: string, filter: object) =>
      [...queryKeys.pipeline.deals(pipelineId), "board", filter] as const,
    column: (
      pipelineId: string,
      stageId: string,
      filter: object,
      sort: string,
    ) =>
      [
        ...queryKeys.pipeline.deals(pipelineId),
        "column",
        stageId,
        filter,
        sort,
      ] as const,
    /** One deal, for the drawer: under its origin, so whatever refreshes the
     *  board refreshes it too. */
    deal: (pipelineId: string, id: string) =>
      [...queryKeys.pipeline.deals(pipelineId), "deal", id] as const,
    /** A deal's history: under its origin too, so a move, a status or a
     *  hand-over reads it again with the board. */
    dealHistory: (pipelineId: string, id: string) =>
      [...queryKeys.pipeline.deals(pipelineId), "history", id] as const,
    /** A contact's deals in every origin (the contact modal's tab). */
    contactDeals: (contactId: string) =>
      [...queryKeys.pipeline.all, "contact-deals", contactId] as const,
    lostReasons: () => [...queryKeys.pipeline.all, "lost-reasons"] as const,
    /** An origin's inbound webhooks. */
    webhooks: (pipelineId: string) =>
      [...queryKeys.pipeline.all, "webhooks", pipelineId] as const,
    /** Whom an inbound webhook can give its leads to. */
    webhookAssignees: () =>
      [...queryKeys.pipeline.all, "webhook-assignees"] as const,
    /** The lost reasons a picker shows, by its search. */
    lostReasonPage: (search: string) =>
      [...queryKeys.pipeline.lostReasons(), "page", search] as const,
  },
  emailMarketing: {
    all: ["email-marketing"] as const,
    /** The account's MillionSend connection (`null` when none). */
    connection: () => [...queryKeys.emailMarketing.all, "connection"] as const,
    /** The sending domain's tracking, read from MillionSend. */
    tracking: () =>
      [...queryKeys.emailMarketing.connection(), "tracking"] as const,
    templates: () => [...queryKeys.emailMarketing.all, "templates"] as const,
    template: (id: string) =>
      [...queryKeys.emailMarketing.templates(), id] as const,
    /** The day's quota of the campaigns. */
    quota: () => [...queryKeys.emailMarketing.all, "quota"] as const,
    campaigns: () => [...queryKeys.emailMarketing.all, "campaigns"] as const,
    campaignList: (status: string | null) =>
      [...queryKeys.emailMarketing.campaigns(), "list", status] as const,
    campaign: (id: string) =>
      [...queryKeys.emailMarketing.campaigns(), "detail", id] as const,
    /** Every page of a campaign's recipients, whatever the filter. */
    campaignRecipients: (id: string) =>
      [...queryKeys.emailMarketing.campaigns(), "recipients", id] as const,
    recipients: (id: string, filter: string | null, search = "") =>
      [
        ...queryKeys.emailMarketing.campaignRecipients(id),
        filter,
        search,
      ] as const,
    audience: (input: unknown) =>
      [...queryKeys.emailMarketing.campaigns(), "audience", input] as const,
  },
  account: {
    all: ["account"] as const,
    apiTokens: () => [...queryKeys.account.all, "api-tokens"] as const,
    apiHealth: () => [...queryKeys.account.all, "api-health"] as const,
    /** The MCP server's tools and prompts: they change only with a deploy. */
    mcpReference: () => [...queryKeys.account.all, "mcp-reference"] as const,
    /** The applications connected by OAuth. */
    oauthGrants: () => [...queryKeys.account.all, "oauth-grants"] as const,
    /** The consent screen of one authorization request. */
    oauthConsent: (request: string) =>
      [...queryKeys.account.all, "oauth-consent", request] as const,
  },
  accountWebhooks: {
    all: ["account-webhooks"] as const,
    operations: (account: string, filter: object) =>
      [
        ...queryKeys.accountWebhooks.all,
        "operations",
        account,
        filter,
      ] as const,
    list: () => [...queryKeys.accountWebhooks.all, "list"] as const,
    /** What one of them never took. */
    failed: (id: string) =>
      [...queryKeys.accountWebhooks.all, "failed", id] as const,
  },
  aiActions: {
    all: ["ai-actions"] as const,
    /** The account's agents, with their policies. */
    agents: () => [...queryKeys.aiActions.all, "agents"] as const,
    /** The queue of an agent, a page at a time. */
    works: (agentId: string) =>
      [...queryKeys.aiActions.all, "works", agentId] as const,
    /** Every list of actions, whatever its tab and its filter. */
    actionLists: () => [...queryKeys.aiActions.all, "actions"] as const,
    /** One list (Pendentes or Histórico), a page at a time. */
    actions: (tab: string, filters: unknown) =>
      [...queryKeys.aiActions.actionLists(), tab, filters] as const,
    action: (id: string) => [...queryKeys.aiActions.all, "action", id] as const,
    /** How many requests wait: the badge of the menu and of Pendentes. */
    summary: () => [...queryKeys.aiActions.all, "summary"] as const,
    /** The WhatsApp notices: the notifier, the user's number, the message. */
    notices: () => [...queryKeys.aiActions.all, "notices"] as const,
    /** The notifier's pairing. Each try to connect has its own. */
    notifierQr: (attempt: number) =>
      [...queryKeys.aiActions.all, "notifier-qr", attempt] as const,
    /** A notice as it would arrive, for what is on the form. */
    noticePreview: (input: {
      type: string;
      body?: string;
      yesWord?: string;
      noWord?: string;
    }) =>
      [
        ...queryKeys.aiActions.all,
        "notice-preview",
        input.type,
        input.body ?? null,
        input.yesWord ?? null,
        input.noWord ?? null,
      ] as const,
  },
  messaging: {
    all: ["messaging"] as const,
    /** A send of any channel, polled until it settles. */
    sentMessage: (deviceId: string, messageId: string) =>
      [...queryKeys.messaging.all, "sent", deviceId, messageId] as const,
    /** The conversations an Instagram Sandbox can write to. */
    recipients: (deviceId: string) =>
      [...queryKeys.messaging.all, "recipients", deviceId] as const,
  },
  conversations: {
    all: ["conversations"] as const,
    /** Every list, whatever its filter. */
    allChats: () => [...queryKeys.conversations.all, "chats"] as const,
    assignees: () => [...queryKeys.conversations.all, "assignees"] as const,
    /** One list of the inbox, a page at a time. The devices are sorted by the
     *  caller, so the same choice is the same list. */
    inbox: (
      filter: Pick<InboxQueryDTO, "assignee" | "reply" | "window"> & {
        tab: string;
        channel: string | null;
        deviceIds: readonly string[];
        search: string;
        /** The period, as instants; absent or null is open. */
        from?: string | null;
        to?: string | null;
      },
    ) =>
      [
        ...queryKeys.conversations.allChats(),
        "inbox",
        filter.tab,
        filter.channel ?? "all",
        filter.deviceIds.join(","),
        filter.search,
        filter.from ?? "",
        filter.to ?? "",
        filter.assignee ?? null,
        filter.reply ?? "",
        filter.window ?? "",
      ] as const,
    /** Every chat read by its id. */
    chatsById: () => [...queryKeys.conversations.allChats(), "by-id"] as const,
    /** A chat read by its id: the one a link opens, when no list has it. */
    chat: (chatId: string) =>
      [...queryKeys.conversations.chatsById(), chatId] as const,
    /** The unread chats of the account: the dot on the menu. */
    summary: () => [...queryKeys.conversations.all, "summary"] as const,
    /** The messages of a conversation, a page at a time from the newest.
     *  Never polled: the live stream patches it. */
    messages: (chatId: string) =>
      [...queryKeys.conversations.all, "messages", chatId] as const,
    /** The messages of a chat that wait for their time, or that failed. */
    scheduled: (chatId: string) =>
      [...queryKeys.conversations.all, "scheduled", chatId] as const,
  },
} as const;
