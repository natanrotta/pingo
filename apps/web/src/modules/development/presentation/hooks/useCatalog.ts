import { useMemo } from "react";
import { ROUTE_PATHS } from "@/app/router/RoutePaths";
import { CATALOG_GROUPS, type CatalogEntry } from "@/shared/components/catalog";
import {
  FOUNDATIONS,
  FOUNDATION_GROUP,
  FOUNDATION_GROUP_LABEL,
  GROUP_LABELS,
} from "../../domain/entities/StyleguideNav";

const catalogFiles = import.meta.glob<Record<string, CatalogEntry>>(
  "/src/shared/**/*.catalog.tsx",
  { eager: true },
);
const sources = import.meta.glob<string>("/src/shared/**/*.catalog.tsx", {
  query: "?raw",
  import: "default",
});

function normalize(text: string) {
  return text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
}

const entries = Object.entries(catalogFiles)
  .flatMap(([path, exports]) =>
    Object.values(exports)
      .filter((entry) => entry && typeof entry === "object" && "id" in entry)
      .map((entry) => ({ ...entry, loadSource: sources[path] })),
  )
  .sort((a, b) => a.name.localeCompare(b.name, "pt-BR"));

export type GuideEntry = (typeof entries)[number];
function link(
  group: string,
  item: { id: string; name: string },
  terms: string[],
) {
  return {
    name: item.name,
    to: `${ROUTE_PATHS.styleguide}/${group}/${item.id}`,
    keywords: normalize([item.name, item.id, ...terms].join(" ")),
  };
}

export const sections = [
  {
    group: FOUNDATION_GROUP,
    label: FOUNDATION_GROUP_LABEL,
    items: FOUNDATIONS.map((item) =>
      link(FOUNDATION_GROUP, item, [FOUNDATION_GROUP_LABEL]),
    ),
  },
  ...CATALOG_GROUPS.map((group) => ({
    group,
    label: GROUP_LABELS[group],
    items: entries
      .filter((entry) => entry.group === group)
      .map((entry) =>
        link(group, entry, [
          GROUP_LABELS[group],
          entry.description,
          ...entry.components,
        ]),
      ),
  })),
].filter((section) => section.items.length);

export const pages = sections.flatMap((section) => section.items);
export const componentCount = entries.length;
export const firstPage = `${ROUTE_PATHS.styleguide}/actions/button`;

export function findCatalogEntry(id: string | undefined) {
  return entries.find((entry) => entry.id === id);
}

export function filterCatalog(search: string) {
  const terms = normalize(search.trim()).split(/\s+/);
  if (!terms[0]) return sections;
  return sections
    .map((section) => ({
      ...section,
      items: section.items.filter((item) =>
        terms.every((term) => item.keywords.includes(term)),
      ),
    }))
    .filter((section) => section.items.length);
}

export function useCatalog(search: string) {
  return useMemo(() => filterCatalog(search), [search]);
}
