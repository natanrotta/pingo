import { defineCatalogEntry, editable } from "../catalog";
import { useState } from "react";
import { Stepper as BaseStepper } from "./Stepper";

const Stepper = editable(
  BaseStepper,
  { current: { min: 0, max: 2 }, ariaLabel: "text" },
  { bind: { current: "onStepClick" } },
);

function Example({
  initial,
  ...props
}: Omit<React.ComponentProps<typeof Stepper>, "current" | "onStepClick"> & {
  initial: number;
}) {
  const [value, setValue] = useState<number>(initial);
  return <Stepper {...props} current={value} onStepClick={setValue} />;
}

export const stepperCatalog = defineCatalogEntry({
  id: "stepper",
  name: "Etapas",
  group: "navigation",
  components: ["Stepper"],
  description: "Indica a posição atual de um fluxo com várias etapas.",
  preview: "block",
  example: {
    name: "Stepper · props",
    render: () => (
      <Example
        initial={1}
        steps={["Configuração", "Contatos", "Resumo"]}
        ariaLabel="Etapas"
      />
    ),
  },
  variants: [],
  rules: {
    do: ["Numere a partir de zero e permita voltar às etapas já preenchidas."],
  },
});
