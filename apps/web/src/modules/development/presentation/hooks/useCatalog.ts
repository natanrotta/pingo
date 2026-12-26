import { useMemo } from "react";
import { ROUTE_PATHS } from "@/app/router/RoutePaths";
import { groups, type CatalogEntry } from "@/shared/components/catalog/entry";

const entries = import.meta.glob<CatalogEntry>(
  [
    "/src/shared/components/**/*.catalog.tsx",
    "../components/styleguide/*.catalog.tsx",
  ],
  { eager: true, import: "default" },
);
const sources = import.meta.glob<string>(
  [
    "/src/shared/components/**/*.catalog.tsx",
    "../components/styleguide/*.catalog.tsx",
  ],
  { query: "?raw", import: "default" },
);

function normalize(text: string) {
  return text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
}

export const catalog = Object.entries(entries)
  .map(([path, entry]) => ({
    ...entry,
    to: `${ROUTE_PATHS.styleguide}/${entry.group}/${entry.id}`,
    loadSource: sources[path],
    keywords: normalize(
      [
        entry.id,
        entry.title,
        groups[entry.group],
        entry.description,
        ...entry.components,
      ].join(" "),
    ),
  }))
  .sort((a, b) => a.order - b.order);

// The overview retains its historical sequence. Previous/next follow the sidebar.
const sections = Object.entries(groups).map(([group, label]) => ({
  label,
  items: catalog.filter((item) => item.group === group),
}));
export const pages = sections.flatMap((section) => section.items);

export type GuideEntry = (typeof catalog)[number];

export function useCatalog(search: string) {
  return useMemo(() => {
    const terms = normalize(search.trim()).split(/\s+/);
    return sections
      .map(({ label, items }) => ({
        label,
        items: items.filter((item) =>
          terms.every((term) => item.keywords.includes(term)),
        ),
      }))
      .filter((section) => section.items.length);
  }, [search]);
}
