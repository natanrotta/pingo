import { defineCatalogEntry, editable } from "../catalog";
import { useState } from "react";
import { SecretField as BaseSecretField } from "./SecretField";

const SecretField = editable(
  BaseSecretField,
  {
    label: "text",
    value: "text",
    error: "text",
    helperText: "text",
    placeholder: "text",
    isReadOnly: false,
    disabled: false,
  },
  { bind: { value: "onChange" } },
);

function Example({
  initial,
  ...props
}: Omit<React.ComponentProps<typeof SecretField>, "value" | "onChange"> & {
  initial: string;
}) {
  const [value, setValue] = useState<string>(initial);
  return <SecretField {...props} value={value} onChange={setValue} />;
}

export const secretFieldCatalog = defineCatalogEntry({
  id: "secret-field",
  name: "Segredo",
  group: "forms",
  components: ["SecretField"],
  description: "Protege a exibição de chaves e segredos de integração.",
  preview: "block",
  example: {
    name: "SecretField · props",
    render: () => (
      <Example initial="whsec_exemplo" label="Segredo do webhook" />
    ),
  },
  variants: [],
  states: [
    {
      name: "Somente leitura",
      render: () => <Example initial="pgo_exemplo" label="Token" isReadOnly />,
    },
  ],
  rules: { do: ["Use somente valores fictícios nas demonstrações."] },
});
