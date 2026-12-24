import { useEffect, useState } from "react";
import { Button as BaseButton, HStack } from "@chakra-ui/react";
import { CatalogBindings, defineCatalogEntry, editable } from "../catalog";
import { FiPlus } from "../icons";

import { buttonRecipe } from "@pingo/theme";

const Button = editable(BaseButton, {
  children: "text",
  variant: Object.keys(buttonRecipe.variants?.variant ?? {}),
  size: ["2xs", "xs", "sm", "md", "lg", "xl"],
  loading: false,
  disabled: false,
});

function SaveExample() {
  const [isSaving, setIsSaving] = useState(false);
  useEffect(() => {
    if (!isSaving) return;
    const timer = window.setTimeout(() => setIsSaving(false), 1200);
    return () => window.clearTimeout(timer);
  }, [isSaving]);
  return (
    <HStack gap={3}>
      <CatalogBindings value={{ loading: setIsSaving }}>
        <Button
          variant="solid"
          loading={isSaving}
          onClick={() => setIsSaving(true)}
        >
          Salvar alterações
        </Button>
      </CatalogBindings>
      <Button variant="outline" onClick={() => setIsSaving(false)}>
        Cancelar
      </Button>
    </HStack>
  );
}

export const buttonCatalog = defineCatalogEntry({
  id: "button",
  name: "Botão",
  group: "actions",
  components: ["Button"],
  description:
    "Dispara uma ação. Primário para a ação principal da tela, secundário e fantasma para as demais.",
  example: {
    name: "Button · props",
    render: () => (
      <Button variant="solid" size="sm" colorPalette="brand">
        Salvar
      </Button>
    ),
  },
  variants: [
    {
      name: "Salvar com carregamento",
      description: "Clique para ver o carregamento.",
      render: () => <SaveExample />,
    },
    {
      name: "Primário",
      description: "Ação principal",
      render: () => <Button variant="solid">Criar campanha</Button>,
    },
    {
      name: "Secundário",
      description: "Ação de apoio",
      render: () => <Button variant="outline">Exportar</Button>,
    },
    {
      name: "Sutil",
      description: "Ação de peso médio",
      render: () => <Button variant="subtle">Duplicar</Button>,
    },
    {
      name: "Fantasma",
      description: "Ação de baixo peso",
      render: () => <Button variant="ghost">Cancelar</Button>,
    },
    {
      name: "Perigo",
      description: "Confirme antes de excluir.",
      render: () => <Button variant={"danger" as "solid"}>Excluir</Button>,
    },
    {
      name: "Com ícone",
      description: "Ícone antes do rótulo",
      render: () => (
        <Button variant="solid" size="sm">
          <FiPlus /> Adicionar
        </Button>
      ),
    },
  ],
  states: [
    { name: "Carregando", render: () => <Button loading>Salvar</Button> },
    { name: "Desabilitado", render: () => <Button disabled>Salvar</Button> },
  ],
  rules: {
    do: [
      "Reserve o botão primário para a ação principal da tela.",
      "Comece o rótulo com um verbo no infinitivo.",
      "Ação destrutiva usa a variante danger e passa por ConfirmDialog.",
    ],
    dont: ["Evite cores literais. As variantes já usam os tokens do tema."],
  },
});
