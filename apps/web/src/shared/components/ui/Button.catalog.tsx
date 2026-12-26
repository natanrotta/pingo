import { FiPlus } from "../icons";
import { useState, useEffect } from "react";
import { Button, Code, Flex, Stack } from "@chakra-ui/react";
import { buttonRecipe } from "@pingo/theme";
import {
  CatalogBindings,
  editable,
  sample,
  type CatalogEntry,
} from "@/shared/components/catalog/entry";

const buttonVariants = Object.keys(buttonRecipe.variants?.variant ?? {});
const BUTTON_SIZES = ["2xs", "xs", "sm", "md", "lg"] as const;
function ButtonSection() {
  return (
    <>
      <Stack gap={4}>
        {buttonVariants.map((variant) => (
          <Flex key={variant} gap={3} align="center" wrap="wrap">
            <Code minW="80px">{variant}</Code>
            {BUTTON_SIZES.map((size) => (
              // The recipe adds variants Chakra's generated types don't know. Its
              // variants paint explicit tokens, so `colorPalette` only reaches the
              // states they leave to Chakra's defaults — mirroring the app's call sites.
              <Button
                key={size}
                size={size}
                variant={variant as "solid"}
                colorPalette="brand"
              >
                {size}
              </Button>
            ))}
            <Button
              size="sm"
              variant={variant as "solid"}
              colorPalette="brand"
              disabled
            >
              desabilitado
            </Button>
            <Button
              size="sm"
              variant={variant as "solid"}
              colorPalette="brand"
              loading
            >
              carregando
            </Button>
          </Flex>
        ))}
      </Stack>
    </>
  );
}

const ExampleButton = editable(Button, {
  children: "text",
  variant: buttonVariants,
  size: BUTTON_SIZES,
  loading: false,
  disabled: false,
});
function SaveExample() {
  const [saving, setSaving] = useState(false);
  useEffect(() => {
    if (!saving) return;
    const timer = window.setTimeout(() => setSaving(false), 1200);
    return () => window.clearTimeout(timer);
  }, [saving]);
  return (
    <Flex gap="3">
      <CatalogBindings value={{ loading: setSaving }}>
        <ExampleButton
          variant="solid"
          loading={saving}
          onClick={() => setSaving(true)}
        >
          Salvar alterações
        </ExampleButton>
      </CatalogBindings>
      <ExampleButton variant="outline" onClick={() => setSaving(false)}>
        Cancelar
      </ExampleButton>
    </Flex>
  );
}

export default {
  avoid: "Evite duas ações primárias lado a lado e rótulos genéricos como OK.",

  example: sample("Button · props", () => (
    <ExampleButton variant="solid" size="sm" colorPalette="brand">
      Salvar
    </ExampleButton>
  )),
  variants: [
    sample(
      "Salvar com carregamento",
      () => <SaveExample />,
      "Clique para ver o carregamento.",
    ),
    sample(
      "Primário",
      () => <ExampleButton variant="solid">Criar contato</ExampleButton>,
      "Ação principal",
    ),
    sample(
      "Secundário",
      () => <ExampleButton variant="outline">Exportar</ExampleButton>,
      "Ação de apoio",
    ),
    sample(
      "Sutil",
      () => <ExampleButton variant="subtle">Duplicar</ExampleButton>,
      "Ação de peso médio",
    ),
    sample(
      "Fantasma",
      () => <ExampleButton variant="ghost">Cancelar</ExampleButton>,
      "Ação de baixo peso",
    ),
    sample(
      "Perigo",
      () => (
        <ExampleButton variant={"danger" as "solid"}>Excluir</ExampleButton>
      ),
      "Ação destrutiva, sempre com confirmação",
    ),
    sample(
      "Com ícone",
      () => (
        <ExampleButton>
          <FiPlus />
          Adicionar
        </ExampleButton>
      ),
      "Ícone antes do rótulo",
    ),
  ],
  states: [
    sample("Carregando", () => <ExampleButton loading>Salvando</ExampleButton>),
    sample("Desabilitado", () => (
      <ExampleButton disabled>Continuar</ExampleButton>
    )),
  ],
  id: "buttons",
  title: "Botão",
  group: "acoes",
  components: ["Button"],
  description:
    "Dispara uma ação. Use o primário para a ação principal da tela e o secundário ou fantasma para as demais.",
  rule: "Use uma ação principal por contexto. Durante o envio, mantenha o botão em loading.",
  order: 30,
  Preview: ButtonSection,
} satisfies CatalogEntry;
