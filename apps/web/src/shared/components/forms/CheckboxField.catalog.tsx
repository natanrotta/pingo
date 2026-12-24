import { defineCatalogEntry, editable } from "../catalog";
import { useState } from "react";
import { CheckboxField as BaseCheckboxField } from "./CheckboxField";

const CheckboxField = editable(
  BaseCheckboxField,
  { label: "text", description: "text", checked: false, disabled: false },
  { bind: { checked: "onChange" } },
);

function Example({
  initial,
  ...props
}: Omit<React.ComponentProps<typeof CheckboxField>, "checked" | "onChange"> & {
  initial: boolean;
}) {
  const [value, setValue] = useState<boolean>(initial);
  return <CheckboxField {...props} checked={value} onChange={setValue} />;
}

export const checkboxFieldCatalog = defineCatalogEntry({
  id: "checkbox-field",
  name: "Caixa de seleção",
  group: "forms",
  components: ["CheckboxField"],
  description: "Ativa ou desativa uma opção independente.",
  preview: "block",
  example: {
    name: "CheckboxField · props",
    render: () => (
      <Example
        initial={true}
        label="Receber avisos"
        description="Enviar alertas por e-mail."
      />
    ),
  },
  variants: [],
  states: [
    {
      name: "Desabilitada",
      render: () => <Example initial={false} label="Enviar resumo" disabled />,
    },
  ],
  rules: { do: ["Descreva o que acontece quando a opção está marcada."] },
});
