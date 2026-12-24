import { defineCatalogEntry, editable } from "../catalog";
import { useState } from "react";
import { FormField as BaseFormField } from "./FormField";

const FormField = editable(
  BaseFormField,
  {
    label: "text",
    value: "text",
    error: "text",
    helperText: "text",
    placeholder: "text",
    required: false,
    disabled: false,
    size: ["sm", "md", "lg"],
  },
  { bind: { value: "onChange" } },
);

function Example({
  initial,
  ...props
}: Omit<React.ComponentProps<typeof FormField>, "value" | "onChange"> & {
  initial: string;
}) {
  const [value, setValue] = useState<string>(initial);
  return <FormField {...props} value={value} onChange={setValue} />;
}

export const formFieldCatalog = defineCatalogEntry({
  id: "form-field",
  name: "Campo de texto",
  group: "forms",
  components: ["FormField"],
  description: "Entrada de uma linha com rótulo, ajuda e validação.",
  preview: "block",
  example: {
    name: "FormField · props",
    render: () => (
      <Example
        initial="Atendimento"
        label="Nome"
        placeholder="Nome do dispositivo"
      />
    ),
  },
  variants: [
    {
      name: "Com ajuda",
      render: () => (
        <Example
          initial=""
          label="Webhook"
          helperText="URL para receber os eventos."
          placeholder="https://"
        />
      ),
    },
    {
      name: "Obrigatório",
      render: () => <Example initial="" label="Nome" required />,
    },
  ],
  states: [
    {
      name: "Com erro",
      render: () => (
        <Example
          initial="abc"
          label="E-mail"
          error="Confira o endereço de e-mail."
        />
      ),
    },
    {
      name: "Desabilitado",
      render: () => <Example initial="Vendas" label="Nome" disabled />,
    },
  ],
  rules: {
    do: ["Descreva o valor esperado na ajuda e indique como corrigir um erro."],
  },
});
