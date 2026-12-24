import { defineCatalogEntry, editable } from "../catalog";
import { useState } from "react";
import { NumberField as BaseNumberField } from "./NumberField";

const NumberField = editable(
  BaseNumberField,
  { label: "text", value: { min: 0, max: 10 }, error: "text", disabled: false },
  { bind: { value: "onChange" } },
);

function Example({
  initial,
  ...props
}: Omit<React.ComponentProps<typeof NumberField>, "value" | "onChange"> & {
  initial: number;
}) {
  const [value, setValue] = useState<number>(initial);
  return <NumberField {...props} value={value} onChange={setValue} />;
}

export const numberFieldCatalog = defineCatalogEntry({
  id: "number-field",
  name: "Campo numérico",
  group: "forms",
  components: ["NumberField"],
  description:
    "Quantidade ajustável pelo teclado e pelos botões de incremento.",
  preview: "block",
  example: {
    name: "NumberField · props",
    render: () => <Example initial={3} label="Tentativas" min={0} max={10} />,
  },
  variants: [
    {
      name: "Limite superior",
      render: () => (
        <Example initial={10} label="Tentativas" min={0} max={10} />
      ),
    },
  ],
  rules: { do: ["Defina limites compatíveis com a operação."] },
});
