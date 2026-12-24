import { Box, Stack, Text } from "@chakra-ui/react";
import { textStyles } from "@pingo/theme";
import { DocSection } from "../DocSection";

const SIZES = [
  "2xs",
  "xs",
  "sm",
  "md",
  "lg",
  "xl",
  "2xl",
  "3xl",
  "4xl",
] as const;

export function TypographyDoc() {
  return (
    <>
      <DocSection
        id="text-styles"
        title="Estilos de texto"
        description="Prefira textStyle a combinar tamanho e peso à mão."
      >
        <Stack gap={4}>
          {Object.keys(textStyles as Record<string, unknown>).map((style) => (
            <Box
              key={style}
              borderBottomWidth="1px"
              borderColor="border.subtle"
              pb={3}
            >
              <Text textStyle="caption" color="text.muted" fontFamily="mono">
                textStyle={JSON.stringify(style)}
              </Text>
              <Text textStyle={style}>
                Uma caixa de entrada para todos os canais
              </Text>
            </Box>
          ))}
        </Stack>
      </DocSection>
      <DocSection
        id="scale"
        title="Escala"
        description="Tamanhos em rem respeitam a preferência de fonte do usuário."
      >
        <Stack gap={2}>
          {SIZES.map((size) => (
            <Text key={size} fontSize={size}>
              <Text
                as="span"
                fontFamily="mono"
                color="text.muted"
                fontSize="xs"
                mr={3}
              >
                {size}
              </Text>
              Conversas em atendimento
            </Text>
          ))}
        </Stack>
      </DocSection>
    </>
  );
}
