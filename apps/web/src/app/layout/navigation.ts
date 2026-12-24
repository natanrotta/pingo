import type { AccountSeatDTO } from "@pingo/shared-types";
import { matchPath } from "react-router-dom";
import {
  FiCode,
  FiFileText,
  FiKanban,
  FiMail,
  FiMessageCircle,
  FiShapes,
  FiSmartphone,
  FiSparkles,
  FiUsers,
} from "@/shared/components/icons";
import type { IconType } from "@/shared/components/icons";
import { ROUTE_PATHS } from "@/app/router/RoutePaths";

const required = {
  inbox: "INBOX",
  contacts: "CONTACTS",
  pipeline: "PIPELINE",
  emailMarketing: "EMAIL_MARKETING",
  devices: "DEVICES",
  templates: "TEMPLATES",
  aiActions: "AI_ACTIONS",
  api: "PUBLIC_API",
} as const;

export interface NavigationItem {
  id: keyof typeof required | "styleguide";
  labelKey: string;
  to: string;
  icon: IconType;
  /** Wears the dot when a chat of the account has a message not read. */
  showsUnread?: boolean;
}

/** How many things wait for the user behind an item (Ações da IA). */
export type NavigationCounts = Partial<Record<NavigationItem["id"], number>>;

/** The rail and the bottom navigation, in this order. Settings is in the
 *  account menu; the Sandbox is a tab of each device. */
export const navigationItems = [
  {
    id: "inbox",
    labelKey: "nav.inbox",
    to: ROUTE_PATHS.inbox,
    icon: FiMessageCircle,
    showsUnread: true,
  },
  {
    id: "contacts",
    labelKey: "nav.contacts",
    to: ROUTE_PATHS.contacts,
    icon: FiUsers,
  },
  {
    id: "pipeline",
    labelKey: "nav.pipeline",
    to: "/pipeline",
    icon: FiKanban,
  },
  {
    id: "emailMarketing",
    labelKey: "nav.emailMarketing",
    to: ROUTE_PATHS.emailMarketing,
    icon: FiMail,
  },
  {
    id: "devices",
    labelKey: "nav.devices",
    to: ROUTE_PATHS.devices,
    icon: FiSmartphone,
  },
  {
    id: "templates",
    labelKey: "nav.templates",
    to: ROUTE_PATHS.templates,
    icon: FiFileText,
  },
  {
    id: "aiActions",
    labelKey: "nav.aiActions",
    to: ROUTE_PATHS.aiActions,
    icon: FiSparkles,
  },
  { id: "api", labelKey: "nav.api", to: ROUTE_PATHS.api, icon: FiCode },
] satisfies NavigationItem[];

/** The item of the page on screen, or -1. A prefix match: `/devices` stays
 *  active on `/devices/:id`. */
export function activeNavigationIndex(
  pathname: string,
  items: NavigationItem[] = navigationItems,
): number {
  return items.findIndex(
    ({ to }) => matchPath({ path: to, end: false }, pathname) !== null,
  );
}

export function navigationFor(account?: AccountSeatDTO): NavigationItem[] {
  return account
    ? navigationItems.filter((item) =>
        account.features.includes(required[item.id]),
      )
    : navigationItems;
}

export function railItemsFor(account?: AccountSeatDTO): NavigationItem[] {
  const items = navigationFor(account);
  if (!import.meta.env.DEV) return items;

  return [
    ...items,
    {
      id: "styleguide",
      labelKey: "nav.styleguide",
      to: ROUTE_PATHS.styleguide,
      icon: FiShapes,
    },
  ];
}
