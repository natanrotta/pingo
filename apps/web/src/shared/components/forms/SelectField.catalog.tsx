import { defineCatalogEntry, editable } from "../catalog";
import { useState } from "react";
import { SelectField as BaseSelectField } from "./SelectField";

const SelectField = editable(
  BaseSelectField,
  {
    label: "text",
    value: ["text", "image"],
    error: "text",
    isDisabled: false,
    options: { items: { label: "text" } },
  },
  { bind: { value: "onChange" } },
);

function Example({
  initial,
  ...props
}: Omit<React.ComponentProps<typeof SelectField>, "value" | "onChange"> & {
  initial: string;
}) {
  const [value, setValue] = useState<string>(initial);
  return <SelectField {...props} value={value} onChange={setValue} />;
}

export const selectFieldCatalog = defineCatalogEntry({
  id: "select-field",
  name: "Seleção",
  group: "forms",
  components: ["SelectField"],
  description: "Lista fechada de opções em um formulário.",
  preview: "block",
  example: {
    name: "SelectField · props",
    render: () => (
      <Example
        initial="text"
        label="Formato"
        options={[
          { value: "text", label: "Texto" },
          { value: "image", label: "Imagem" },
        ]}
      />
    ),
  },
  variants: [],
  states: [
    {
      name: "Desabilitada",
      render: () => (
        <Example
          initial="image"
          label="Formato"
          isDisabled
          options={[
            { value: "text", label: "Texto" },
            { value: "image", label: "Imagem" },
          ]}
        />
      ),
    },
  ],
  rules: { do: ["Mantenha um identificador estável por opção."] },
});
