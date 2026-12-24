import { defineCatalogEntry, editable } from "../catalog";
import { useState } from "react";
import { SegmentedControl as BaseSegmentedControl } from "./SegmentedControl";

const SegmentedControl = editable(
  BaseSegmentedControl,
  {
    value: ["text", "image"],
    variant: ["track", "grid", "card"],
    isFitted: false,
    options: { items: { label: "text", disabled: false } },
  },
  { bind: { value: "onChange" } },
);

function Example({
  initial,
  ...props
}: Omit<React.ComponentProps<typeof SegmentedControl>, "value" | "onChange"> & {
  initial: string;
}) {
  const [value, setValue] = useState<string>(initial);
  return <SegmentedControl {...props} value={value} onChange={setValue} />;
}

export const segmentedControlCatalog = defineCatalogEntry({
  id: "segmented-control",
  name: "Controle segmentado",
  group: "navigation",
  components: ["SegmentedControl"],
  description: "Alterna entre opções mutuamente exclusivas.",
  preview: "block",
  example: {
    name: "SegmentedControl · props",
    render: () => (
      <Example
        initial="text"
        ariaLabel="Tipo"
        variant="track"
        options={[
          { value: "text", label: "Texto" },
          { value: "image", label: "Imagem" },
        ]}
      />
    ),
  },
  variants: [
    {
      name: "Grade",
      render: () => (
        <Example
          initial="image"
          ariaLabel="Tipo"
          variant="grid"
          options={[
            { value: "text", label: "Texto" },
            { value: "image", label: "Imagem" },
          ]}
        />
      ),
    },
    {
      name: "Cartões",
      render: () => (
        <Example
          initial="text"
          ariaLabel="Tipo"
          variant="card"
          options={[
            { value: "text", label: "Texto" },
            { value: "image", label: "Imagem" },
          ]}
        />
      ),
    },
  ],
  rules: { do: ["Use rótulos curtos e deixe a escolha atual visível."] },
});
