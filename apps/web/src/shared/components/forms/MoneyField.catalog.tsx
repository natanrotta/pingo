import { defineCatalogEntry, editable } from "../catalog";
import { useState } from "react";
import { MoneyField as BaseMoneyField } from "./MoneyField";

const MoneyField = editable(
  BaseMoneyField,
  {
    label: "text",
    value: { min: 0, max: 999999 },
    helperText: "text",
    placeholder: "text",
  },
  { bind: { value: "onChange" } },
);

function Example({
  initial,
  ...props
}: Omit<React.ComponentProps<typeof MoneyField>, "value" | "onChange"> & {
  initial: number | null;
}) {
  const [value, setValue] = useState<number | null>(initial);
  return <MoneyField {...props} value={value} onChange={setValue} />;
}

export const moneyFieldCatalog = defineCatalogEntry({
  id: "money-field",
  name: "Valor monetário",
  group: "forms",
  components: ["MoneyField"],
  description: "Campo de moeda com valor armazenado em centavos.",
  preview: "block",
  example: {
    name: "MoneyField · props",
    render: () => (
      <Example initial={12500} label="Valor do negócio" max={999999} />
    ),
  },
  variants: [],
  states: [
    {
      name: "Sem valor",
      render: () => (
        <Example
          initial={null}
          label="Valor"
          max={999999}
          placeholder="R$ 0,00"
        />
      ),
    },
  ],
  rules: { do: ["Passe o valor e o limite na mesma unidade."] },
});
