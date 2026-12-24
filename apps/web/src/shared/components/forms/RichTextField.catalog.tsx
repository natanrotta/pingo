import { defineCatalogEntry, editable } from "../catalog";
import { useState } from "react";
import { RichTextField as BaseRichTextField } from "./RichTextField";

const RichTextField = editable(BaseRichTextField, {
  label: "text",
  placeholder: "text",
  maxLength: { min: 10, max: 5000 },
});

function Example({
  initial,
  ...props
}: Omit<React.ComponentProps<typeof RichTextField>, "value" | "onChange"> & {
  initial: string | null;
}) {
  const [value, setValue] = useState<string | null>(initial);
  return <RichTextField {...props} value={value} onChange={setValue} />;
}

export const richTextFieldCatalog = defineCatalogEntry({
  id: "rich-text-field",
  name: "Texto formatado",
  group: "forms",
  components: ["RichTextField"],
  description: "Editor de conteúdo com formatação e listas.",
  preview: "block",
  example: {
    name: "RichTextField · props",
    render: () => (
      <Example
        initial="<p>Contato <strong>confirmado</strong>.</p>"
        label="Descrição"
        maxLength={500}
      />
    ),
  },
  variants: [],
  states: [
    {
      name: "Vazio",
      render: () => (
        <Example initial={null} label="Descrição" placeholder="Escreva aqui…" />
      ),
    },
  ],
  rules: { do: ["Indique o limite de caracteres quando houver."] },
});
