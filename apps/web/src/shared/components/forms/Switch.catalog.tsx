import { defineCatalogEntry, editable } from "../catalog";
import { useState } from "react";
import { Switch as BaseSwitch } from "@/components/ui/switch";

function Toggle({
  checked,
  onChange,
  children,
  disabled,
}: {
  checked: boolean;
  onChange: (next: boolean) => void;
  children: string;
  disabled: boolean;
}) {
  return (
    <BaseSwitch
      checked={checked}
      onCheckedChange={({ checked }) => onChange(checked)}
      disabled={disabled}
    >
      {children}
    </BaseSwitch>
  );
}

const Switch = editable(
  Toggle,
  { checked: false, disabled: false, children: "text" },
  { bind: { checked: "onChange" } },
);

function Example({ disabled = false }: { disabled?: boolean }) {
  const [checked, setChecked] = useState(true);
  return (
    <Switch checked={checked} onChange={setChecked} disabled={disabled}>
      Notificações
    </Switch>
  );
}

export const switchCatalog = defineCatalogEntry({
  id: "switch",
  name: "Interruptor",
  group: "forms",
  components: ["Switch"],
  description: "Liga ou desliga uma preferência.",
  example: { name: "Switch · props", render: () => <Example /> },
  variants: [],
  states: [{ name: "Desativado", render: () => <Example disabled /> }],
  rules: { do: ["Descreva o efeito da opção quando estiver ativa."] },
});
