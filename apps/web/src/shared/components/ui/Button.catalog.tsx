import { useState } from "react";
import { FormField } from "../forms/FormField";
import { SelectField } from "../forms/SelectField";
import { SwitchRow } from "../forms/SwitchRow";
import { Button, Code, Flex, Stack } from "@chakra-ui/react";
import { buttonRecipe } from "@pingo/theme";
import type { CatalogEntry } from "@/shared/components/catalog/entry";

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

function EditButton() {
  const [label, setLabel] = useState("Salvar");
  const [variant, setVariant] = useState("solid");
  const [disabled, setDisabled] = useState(false);
  const [loading, setLoading] = useState(false);
  return (
    <Stack gap="5">
      <Flex align="center" justify="center" minH="120px">
        <Button
          variant={variant as "solid"}
          disabled={disabled}
          loading={loading}
          colorPalette="brand"
        >
          {label}
        </Button>
      </Flex>
      <FormField label="Texto do botão" value={label} onChange={setLabel} />
      <SelectField
        label="Variante"
        value={variant}
        onChange={setVariant}
        options={buttonVariants.map((value) => ({ value, label: value }))}
      />
      <SwitchRow
        isFlush
        label="Desabilitado"
        checked={disabled}
        onChange={setDisabled}
      />
      <SwitchRow
        isFlush
        label="Carregando"
        checked={loading}
        onChange={setLoading}
      />
    </Stack>
  );
}

export default {
  id: "buttons",
  title: "Botões",
  group: "acoes",
  components: ["Button"],
  description: "Tamanhos, variantes e estados da receita de botões do tema.",
  rule: "Use uma ação principal por contexto. Durante o envio, mantenha o botão em loading.",
  order: 30,
  Preview: ButtonSection,
  Playground: EditButton,
} satisfies CatalogEntry;
