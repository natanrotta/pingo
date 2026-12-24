import { defineCatalogEntry, editable } from "../catalog";
import { useState } from "react";
import { PageTabs as BasePageTabs } from "./PageTabs";

const PageTabs = editable(
  BasePageTabs,
  {
    value: ["overview", "history"],
    items: {
      items: { label: "text", count: { min: 0, max: 999 }, hasAlert: false },
    },
  },
  { bind: { value: "onChange" } },
);

function Example({
  initial,
  ...props
}: Omit<React.ComponentProps<typeof PageTabs>, "value" | "onChange"> & {
  initial: string;
}) {
  const [value, setValue] = useState<string>(initial);
  return <PageTabs {...props} value={value} onChange={setValue} />;
}

export const pageTabsCatalog = defineCatalogEntry({
  id: "page-tabs",
  name: "Abas",
  group: "navigation",
  components: ["PageTabs"],
  description: "Organiza painéis relacionados em uma mesma página.",
  preview: "block",
  example: {
    name: "PageTabs · props",
    render: () => (
      <Example
        initial="overview"
        ariaLabel="Dispositivo"
        px={0}
        items={[
          { value: "overview", label: "Visão geral" },
          { value: "history", label: "Histórico", count: 24 },
        ]}
      />
    ),
  },
  variants: [],
  rules: { do: ["Informe qual conteúdo as abas organizam."] },
});
