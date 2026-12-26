import {
  isFeatureActive,
  normalizeSeatFeatures,
  type PlatformFeature,
  readableEventTypes,
} from "@pingo/shared-types";

// These tools aggregate across channels. Until the projection accepts a
// channel filter, only offer it when the entire set is authorized.
const channels: PlatformFeature[] = [
  "WHATSAPP_QR",
  "WHATSAPP_OFFICIAL",
  "INSTAGRAM",
];
const inbox: PlatformFeature[] = ["INBOX", ...channels];
const rules: Record<string, PlatformFeature[]> = {};
function allow(features: PlatformFeature[], names: string) {
  for (const name of names.split(" ")) rules[name] = features;
}
allow(
  ["EMAIL_MARKETING"],
  "email_campaigns_cancel email_campaigns_create email_campaigns_pause email_campaigns_resume email_campaigns_schedule email_campaigns_start email_templates_create email_templates_delete email_templates_send_test email_templates_update email_campaigns_get email_campaigns_list email_templates_list reports_email_campaigns",
);
allow(
  ["CONTACTS"],
  "contacts_link_template contacts_set_fields contacts_get contacts_list contacts_create contacts_delete contacts_update",
);
allow(["CONTACT_IMPORTS"], "contacts_import");
allow(["CONTACTS", "TAGS"], "contacts_tag contacts_untag");
allow(["TAGS"], "tags_create tags_delete tags_update tags_list");
allow(
  ["AI_ACTIONS"],
  "agents_list agents_get actions_get actions_list actions_cancel work_next work_done work_events work_list",
);
allow(
  ["PIPELINE"],
  "deals_link_template deals_set_fields deals_assign deals_claim deals_create deals_delete deals_import deals_move deals_set_status deals_update pipeline_groups_create pipelines_create pipelines_save_stages deals_get deals_history deals_list deals_lost_reasons deals_notes_add pipelines_list reports_pipeline",
);
allow(["TEMPLATES"], "templates_sync templates_list");
allow(["INSTAGRAM_INTERACTIONS"], "instagram_interactions instagram_reply");
allow(
  inbox,
  "chats_dismiss chats_handoff chats_mark_read chats_start chats_get chats_list chats_transcript chats_waiting messages_delete messages_send media_download messages_list messages_search updates_get reports_response_time reports_unanswered",
);
allow(
  ["SCHEDULED_MESSAGES", ...inbox],
  "messages_schedule scheduled_messages_cancel scheduled_messages_list scheduled_messages_update",
);
allow(
  ["DEVICES", ...channels],
  "devices_list devices_capabilities devices_stats",
);
allow(["DEVICES", "WHATSAPP_QR"], "devices_disconnect devices_list_groups");
allow(["DEVICES", "DEVICE_WEBHOOKS", ...channels], "devices_update_webhooks");
allow(["AI_ACTIONS", "PIPELINE", ...inbox], "my_work");
allow(["PIPELINE", "CONTACTS", ...inbox], "context_get");
allow(
  [
    "PIPELINE",
    "CONTACTS",
    "EMAIL_MARKETING",
    "DEVICES",
    "AI_ACTIONS",
    ...inbox,
  ],
  "account_overview",
);
export function allowsTool(
  keys: readonly string[],
  name: string,
  readOnly: boolean,
) {
  if (
    !isFeatureActive(keys, "MCP") ||
    (!readOnly && !keys.includes("AI_ACTIONS"))
  )
    return false;
  // Templates, like the settings panel, are shared by both CRM modules.
  if (
    name === "bulk_operations_get" ||
    name === "custom_field_templates_create" ||
    name === "custom_field_templates_list"
  ) {
    return (
      isFeatureActive(keys, "CONTACTS") || isFeatureActive(keys, "PIPELINE")
    );
  }
  // The log of the account gives what the modules of the connection show.
  if (name === "events_list")
    return readableEventTypes(normalizeSeatFeatures(keys)).length > 0;
  return (
    Object.hasOwn(rules, name) &&
    rules[name]!.every((key) => isFeatureActive(keys, key))
  );
}
