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
  /** The board of an origin; with no id, the last one opened. */
  pipeline: "/pipeline/:pipelineId?",
  aiActions: "/ai-actions",
  api: "/settings?tab=api",
  /** Every REST route and MCP tool, like a Swagger. */
  apiReference: "/api/reference",
  settings: "/settings",
  /** The consent of an OAuth connection to the MCP server: outside the shell. */
  oauthConsent: "/oauth/consent",

  notFound: "/404",

  /** DEV-only design-system gallery — never mounted in a production build. */
  styleguide: "/dev/styleguide",
} as const;
