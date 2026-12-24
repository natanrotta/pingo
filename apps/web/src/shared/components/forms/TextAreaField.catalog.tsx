import { defineCatalogEntry, editable } from "../catalog";
import { useState } from "react";
import { TextAreaField as BaseTextAreaField } from "./TextAreaField";

const TextAreaField = editable(
  BaseTextAreaField,
  {
    label: "text",
    value: "text",
    error: "text",
    helperText: "text",
    placeholder: "text",
    rows: { min: 2, max: 10 },
    disabled: false,
  },
  { bind: { value: "onChange" } },
);

function Example({
  initial,
  ...props
}: Omit<React.ComponentProps<typeof TextAreaField>, "value" | "onChange"> & {
  initial: string;
}) {
  const [value, setValue] = useState<string>(initial);
  return <TextAreaField {...props} value={value} onChange={setValue} />;
}

export const textAreaFieldCatalog = defineCatalogEntry({
  id: "text-area-field",
  name: "Área de texto",
  group: "forms",
  components: ["TextAreaField"],
  description: "Mensagem ou anotação de várias linhas.",
  preview: "block",
  example: {
    name: "TextAreaField · props",
    render: () => (
      <Example initial="Como posso ajudar?" label="Mensagem" rows={3} />
    ),
  },
  variants: [],
  states: [
    {
      name: "Limite excedido",
      render: () => (
        <Example
          initial="Olá, tudo bem?"
          label="Saudação"
          error="Use até 10 caracteres."
        />
      ),
    },
  ],
  rules: { do: ["Reserve espaço para o tamanho esperado da resposta."] },
});
