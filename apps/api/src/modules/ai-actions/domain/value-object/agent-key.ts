import { AGENT_COLOR_COUNT, AGENT_KEY_PATTERN } from "@pingo/shared-types";

export const isAgentKey = (value: string): boolean =>
  AGENT_KEY_PATTERN.test(value);

/** The key a name gives: lower case, no accents, hyphens for the rest. Null
 *  when nothing usable is left (a name made only of symbols). */
export function agentKeyFromName(name: string): string | null {
  const key = name
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60)
    .replace(/-+$/, "");
  return isAgentKey(key) ? key : null;
}

/** "sdr-bot" → "Sdr Bot": the name of an agent that MCP created. */
export const agentNameFromKey = (key: string): string =>
  key
    .split("-")
    .filter(Boolean)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(" ")
    .slice(0, 60);

/** The same key always gets the same colour. */
export function agentColorFromKey(key: string): number {
  let hash = 0;
  for (const char of key) hash = (hash * 31 + char.charCodeAt(0)) >>> 0;
  return hash % AGENT_COLOR_COUNT;
}
