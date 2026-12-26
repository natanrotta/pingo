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
        entry.id === "buttons" ? "botões" : "",
        groups[entry.group],
        entry.description,
        ...(entry.group === "fundamentos"
          ? []
          : [...entry.variants, ...(entry.states ?? [])].map(
              (item) => item.name,
            )),
        ...entry.components,
      ].join(" "),
    ),
  }))
  .sort((a, b) => a.order - b.order);

// The overview retains its historical sequence. Previous/next follow the sidebar.
export const sections = Object.entries(groups).map(([group, label]) => ({
  group,
  label,
  items: catalog
    .filter((item) => item.group === group)
    .sort((a, b) => a.title.localeCompare(b.title, "pt-BR")),
}));
export const pages = sections.flatMap((section) => section.items);

export const firstPage = catalog.find((entry) => entry.id === "buttons")!.to;
export const componentCount = catalog
  .filter((entry) => entry.group !== "fundamentos")
  .reduce((total, item) => total + item.components.length, 0);
export type GuideEntry = (typeof catalog)[number];

export function useCatalog(search: string) {
  return useMemo(() => {
    const terms = normalize(search.trim()).split(/\s+/);
    return sections
      .map(({ group, label, items }) => ({
        group,
        label,
        items: items.filter((item) =>
          terms.every((term) => item.keywords.includes(term)),
        ),
      }))
      .filter((section) => section.items.length);
  }, [search]);
}
