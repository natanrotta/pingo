import { useChangeLanguage } from "@/modules/auth";
import { useState } from "react";
import { Flex, Stack } from "@chakra-ui/react";
import { FiEdit2 } from "@/shared/components/icons";
import { FilterBar } from "@/shared/components/ui/FilterBar";
import { InlineSelect } from "@/shared/components/ui/InlineSelect";
import { DeviceTypeIcon } from "@/shared/components/ui/DeviceTypeIcon";
import { ProgressBar } from "@/shared/components/ui/ProgressBar";
import { ActionMenu } from "@/shared/components/ui/ActionMenu";
import { CopyButton } from "@/shared/components/ui/CopyButton";
import { SaveButton } from "@/shared/components/ui/SaveButton";
import { ColorModeToggle } from "@/shared/components/ui/ColorModeToggle";
import { LanguageSelector } from "@/shared/components/ui/LanguageSelector";
import {
  editable,
  sample,
  type CatalogEntry,
} from "@/shared/components/catalog/entry";

function ControlSection() {
  const languageOptions = useChangeLanguage();
  const [search, setSearch] = useState("");
  const [device, setDevice] = useState("official");
  return (
    <>
      <Stack gap={6}>
        <FilterBar searchValue={search} onSearchChange={setSearch} />
        <FilterBar
          searchValue=""
          onSearchChange={() => {}}
          trailing={
            <InlineSelect
              variant="menu"
              ariaLabel="Dispositivo"
              value={device}
              onChange={setDevice}
              options={[
                { value: "all", label: "Todos" },
                {
                  value: "sales",
                  label: "Vendas",
                  icon: <DeviceTypeIcon type="WHATSAPP" />,
                },
                {
                  value: "official",
                  label: "Atendimento",
                  icon: <DeviceTypeIcon type="WHATSAPP_OFFICIAL" />,
                },
              ]}
            />
          }
        />
        <ProgressBar value={0.4} ariaLabel="Progresso" />
        <Flex gap={4} align="center" wrap="wrap">
          <ActionMenu
            items={[{ label: "Editar", icon: FiEdit2, onClick: () => {} }]}
          />
          <CopyButton value="valor" ariaLabel="Copiar valor" />
          <SaveButton isDirty isSaving={false} onClick={() => {}} />
          <SaveButton isDirty={false} isSaving={false} onClick={() => {}} />
          <ColorModeToggle />
          <ColorModeToggle shape="pill" />
          <LanguageSelector {...languageOptions} />
        </Flex>
      </Stack>
    </>
  );
}

const Save = editable(SaveButton, {
  label: "text",
  isDirty: true,
  isSaving: false,
  disabled: false,
});
function SaveAction({ saving = false }: { saving?: boolean }) {
  const [saved, set] = useState(false);
  return (
    <Save
      isDirty={!saved}
      isSaving={saving}
      onClick={() => set(true)}
      label={saved ? "Salvo" : "Salvar"}
    />
  );
}
const Menu = editable(ActionMenu, {
  items: { items: { label: "text", isDanger: false, isDisabled: false } },
  triggerLabel: "text",
  disabled: false,
});
function MenuExample() {
  const [selected, set] = useState("");
  return (
    <Flex align="center" gap="2">
      <Menu
        triggerLabel="Ações"
        items={[
          { label: "Editar", onClick: () => set("Editando") },
          {
            label: "Arquivar",
            isDanger: true,
            onClick: () => set("Arquivado"),
          },
        ]}
      />
      {selected}
    </Flex>
  );
}
const Copy = editable(CopyButton, { value: "text", ariaLabel: "text" });

export default {
  example: sample("ActionMenu · props", () => <MenuExample />),
  variants: [
    sample("Botão salvar", () => <SaveAction />),
    sample("Copiar", () => <Copy value="pingo" ariaLabel="Copiar nome" />),
  ],
  states: [sample("Salvando", () => <SaveAction saving />)],
  id: "controls",
  title: "Controles",
  group: "acoes",
  components: [
    "ActionMenu",
    "CopyButton",
    "SaveButton",
    "ColorModeToggle",
    "LanguageSelector",
    "InlineSelect",
  ],
  description: "Ações de contexto, cópia, salvamento e preferências.",
  rule: "Nomeie o menu pela entidade. Desabilite o salvamento quando não houver mudanças.",
  order: 80,
  Preview: ControlSection,
} satisfies CatalogEntry;
