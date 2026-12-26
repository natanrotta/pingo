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
import type { CatalogEntry } from "@/shared/components/catalog/entry";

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

export default {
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
