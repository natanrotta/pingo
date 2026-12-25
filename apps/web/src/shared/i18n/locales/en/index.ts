// Aggregated en bundle — imported ONLY via dynamic import() from
// shared/i18n/index.ts so the whole language ships as one lazy chunk.
import common from "./common.json";
import auth from "./auth.json";
import settings from "./settings.json";
import devices from "./devices.json";
import conversations from "./conversations.json";
import sandbox from "./sandbox.json";
import official from "./official.json";
import templates from "./templates.json";
import instagram from "./instagram.json";
import contacts from "./contacts.json";
import emailMarketing from "./emailMarketing.json";
import customFields from "./customFields.json";
import pipeline from "./pipeline.json";
import aiActions from "./aiActions.json";
import activity from "./activity.json";
import webhooks from "./webhooks.json";

export default {
  common: common,
  auth: auth,
  settings: settings,
  devices: devices,
  conversations: conversations,
  sandbox: sandbox,
  official: official,
  templates: templates,
  instagram: instagram,
  contacts: contacts,
  emailMarketing: emailMarketing,
  customFields: customFields,
  pipeline: pipeline,
  aiActions: aiActions,
  activity: activity,
  webhooks: webhooks,
} as const;
