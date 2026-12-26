import type { PlatformFeature } from "@pingo/shared-types";

// Only the resources published in public-api.routes.ts have a policy.
// Device identity and its actual channel are checked separately by requireDevice.
export function restFeatures(path: string): PlatformFeature[] | null {
  const route = path.toLowerCase().replace(/\/$/, "");
  if (/^\/bulk-operations\/[^/]+$/.test(route))
    return ["PUBLIC_API", "CONTACTS"];
  if (route === "/contacts/import")
    return ["PUBLIC_API", "CONTACTS", "CONTACT_IMPORTS"];
  if (route === "/contacts/list") return ["PUBLIC_API", "CONTACTS"];
  if (route === "/contacts/tag") return ["PUBLIC_API", "CONTACTS", "TAGS"];
  if (route === "/tags") return ["PUBLIC_API", "TAGS"];
  if (/^\/agents(?:\/[^/]+)?$/.test(route)) return ["PUBLIC_API", "AI_ACTIONS"];
  if (route === "/devices") return ["PUBLIC_API", "DEVICES"];
  const resource = /^\/devices\/[^/]+\/([^/]+)/.exec(route)?.[1];
  switch (resource) {
    case "templates":
      return ["PUBLIC_API", "DEVICES", "TEMPLATES"];
    case "interactions":
      return ["PUBLIC_API", "DEVICES", "INSTAGRAM_INTERACTIONS"];
    case "messages":
    case "chats":
    case "updates":
      return ["PUBLIC_API", "DEVICES", "INBOX"];
    default:
      return null;
  }
}
