import { defineCatalogEntry, editable } from "../catalog";
import { useState } from "react";
import { InlineSelect as BaseInlineSelect } from "./InlineSelect";

const InlineSelect = editable(
  BaseInlineSelect,
  {
    variant: ["native", "menu"],
    value: ["text", "image"],
    options: { items: { label: "text" } },
  },
  { bind: { value: "onChange" } },
);

function Example({
  initial,
  ...props
}: Omit<React.ComponentProps<typeof InlineSelect>, "value" | "onChange"> & {
  initial: string;
}) {
  const [value, setValue] = useState<string>(initial);
  return <InlineSelect {...props} value={value} onChange={setValue} />;
}

export const inlineSelectCatalog = defineCatalogEntry({
  id: "inline-select",
  name: "Seleção em linha",
  group: "forms",
  components: ["InlineSelect"],
  description: "Alterna um filtro compacto dentro de outra barra.",
  example: {
    name: "InlineSelect · props",
    render: () => (
      <Example
        initial="image"
        ariaLabel="Formato"
        variant="menu"
        options={[
          { value: "text", label: "Texto" },
          { value: "image", label: "Imagem" },
        ]}
      />
    ),
  },
  variants: [
    {
      name: "Nativa",
      render: () => (
        <Example
          initial="text"
          ariaLabel="Formato"
          variant="native"
          options={[
            { value: "text", label: "Texto" },
            { value: "image", label: "Imagem" },
          ]}
        />
      ),
    },
  ],
  rules: { do: ["Nomeie o controle mesmo quando não houver rótulo visível."] },
});
