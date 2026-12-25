import { DEVICE_TYPES, type DeviceType } from "./devices.js";

/** Stable product keys in invitation order. Labels are translated by the UI. */
export const FEATURE_CATALOG = {
  DEVICES: { parent: null, description: "Dispositivos" },
  WHATSAPP_QR: { parent: null, description: "WhatsApp por QR" },
  WHATSAPP_OFFICIAL: { parent: null, description: "WhatsApp oficial" },
  TEMPLATES: {
    parent: "WHATSAPP_OFFICIAL",
    description: "Modelos do WhatsApp",
  },
  INSTAGRAM: { parent: null, description: "Instagram" },
  INSTAGRAM_INTERACTIONS: {
    parent: "INSTAGRAM",
    description: "Comentários e menções",
  },
  INBOX: { parent: null, description: "Caixa de entrada" },
  SCHEDULED_MESSAGES: { parent: "INBOX", description: "Mensagens agendadas" },
  CONTACTS: { parent: null, description: "Contatos" },
  CONTACT_IMPORTS: {
    parent: "CONTACTS",
    description: "Importação de contatos",
  },
  TAGS: { parent: null, description: "Etiquetas" },
  PIPELINE: { parent: null, description: "Funil de vendas" },
  PIPELINE_WEBHOOKS: {
    parent: "PIPELINE",
    description: "Webhooks de entrada do funil",
  },
  EMAIL_MARKETING: { parent: null, description: "E-mail marketing" },
  AI_ACTIONS: { parent: null, description: "Ações da IA" },
  PUBLIC_API: { parent: null, description: "API pública" },
  MCP: { parent: "PUBLIC_API", description: "Integração MCP" },
  DEVICE_WEBHOOKS: { parent: null, description: "Webhooks de saída" },
} as const;

export type PlatformFeature = keyof typeof FEATURE_CATALOG;
export const PLATFORM_FEATURES: readonly PlatformFeature[] = Object.freeze(
  Object.keys(FEATURE_CATALOG) as PlatformFeature[],
);

export function normalizeFeatureKeys(
  keys: readonly string[],
): PlatformFeature[] {
  const selected = new Set(keys);
  return PLATFORM_FEATURES.filter((key) => selected.has(key));
}

export function isFeatureActive(
  keys: readonly string[],
  key: PlatformFeature,
): boolean {
  const entry = FEATURE_CATALOG[key];
  return (
    !!entry &&
    keys.includes(key) &&
    (entry.parent === null || keys.includes(entry.parent))
  );
}

export function normalizeSeatFeatures(
  keys: readonly string[],
): PlatformFeature[] {
  return normalizeFeatureKeys(keys).filter((key) => isFeatureActive(keys, key));
}

/** The channels a reader with these modules sees. */
export const channelsFor = (keys: readonly PlatformFeature[]): DeviceType[] =>
  DEVICE_TYPES.filter((type) =>
    keys.includes(type === "WHATSAPP" ? "WHATSAPP_QR" : type),
  );

export interface FeatureAccess {
  role: "ADMIN" | "USER";
  account: readonly string[];
  membership: readonly string[];
}

export function effectiveFeatures(access: FeatureAccess): PlatformFeature[] {
  return normalizeSeatFeatures(
    access.account.filter(
      (key) => access.role === "ADMIN" || access.membership.includes(key),
    ),
  );
}

/** Limited selector projections only. Never authorizes a module or a write. */
export const FEATURE_READERS = {
  CONTACTS: ["PIPELINE", "INBOX"],
  TAGS: ["CONTACTS", "PIPELINE"],
} as const satisfies Partial<
  Record<PlatformFeature, readonly PlatformFeature[]>
>;

export function canReadFeatureOptions(
  access: FeatureAccess,
  key: keyof typeof FEATURE_READERS,
): boolean {
  if (!isFeatureActive(access.account, key)) return false;
  const enabled = effectiveFeatures(access);
  return (
    enabled.includes(key) ||
    FEATURE_READERS[key].some((reader) => enabled.includes(reader))
  );
}
