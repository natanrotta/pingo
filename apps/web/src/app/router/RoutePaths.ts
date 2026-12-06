export const ROUTE_PATHS = {
  signIn: "/sign-in",
  register: "/register",
  forgotPassword: "/forgot-password",
  resetPassword: "/reset-password",
  verifyEmail: "/verify-email",

  devices: "/devices",
  deviceDetail: "/devices/:id",
  inbox: "/inbox",
  templates: "/templates",
  contacts: "/contacts",
  emailMarketing: "/email-marketing",
  /** `:id` is `new` for a template not saved yet. */
  emailTemplateEditor: "/email-marketing/templates/:id",
  emailCampaignNew: "/email-marketing/campaigns/new",
  /** `:id` is `new` for the wizard. */
  emailCampaign: "/email-marketing/campaigns/:id",
  api: "/api",
  settings: "/settings",

  notFound: "/404",

  /** DEV-only design-system gallery — never mounted in a production build. */
  styleguide: "/dev/styleguide",
} as const;
