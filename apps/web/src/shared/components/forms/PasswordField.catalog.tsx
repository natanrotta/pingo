import { defineCatalogEntry, editable } from "../catalog";
import { useState } from "react";
import { PasswordField as BasePasswordField } from "./PasswordField";

const PasswordField = editable(
  BasePasswordField,
  {
    label: "text",
    value: "text",
    error: "text",
    helperText: "text",
    placeholder: "text",
  },
  { bind: { value: "onChange" } },
);

function Example({
  initial,
  ...props
}: Omit<React.ComponentProps<typeof PasswordField>, "value" | "onChange"> & {
  initial: string;
}) {
  const [value, setValue] = useState<string>(initial);
  return <PasswordField {...props} value={value} onChange={setValue} />;
}

export const passwordFieldCatalog = defineCatalogEntry({
  id: "password-field",
  name: "Senha",
  group: "forms",
  components: ["PasswordField"],
  description: "Entrada de senha com controle de visibilidade.",
  preview: "block",
  example: {
    name: "PasswordField · props",
    render: () => (
      <Example
        initial="Senha!123"
        label="Senha"
        helperText="Use pelo menos oito caracteres."
      />
    ),
  },
  variants: [],
  states: [
    {
      name: "Curta",
      render: () => (
        <Example initial="Ab" label="Senha" error="Faltam seis caracteres." />
      ),
    },
  ],
  rules: { do: ["Informe os requisitos antes de validar a senha."] },
});
