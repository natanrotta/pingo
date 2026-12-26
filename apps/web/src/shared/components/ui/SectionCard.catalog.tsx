import { SimpleGrid, Stack, Text } from "@chakra-ui/react";
import { SectionCard } from "@/shared/components/ui/SectionCard";
import { InfoRow } from "@/shared/components/ui/InfoRow";
import { CopyButton } from "@/shared/components/ui/CopyButton";
import { StyleguideLabel } from "@/shared/components/catalog/StyleguideLabel";
import type { CatalogEntry } from "@/shared/components/catalog/entry";

function CardSection() {
  return (
    <>
      <Stack gap={6}>
        <SimpleGrid columns={{ base: 1, md: 2 }} gap={4}>
          {(["default", "sunken"] as const).map((variant) => (
            <SectionCard key={variant} variant={variant} p={4}>
              <Text textStyle="label">SectionCard</Text>
              <StyleguideLabel>{variant}</StyleguideLabel>
            </SectionCard>
          ))}
        </SimpleGrid>
        <SimpleGrid columns={{ base: 1, md: 2 }} gap={4}>
          <SectionCard p={4}>
            <Stack gap={3}>
              <InfoRow label="Número" value="+55 11 99999-0000" />
              <InfoRow
                label="Token"
                value="pgo_ab12…cd34"
                action={
                  <CopyButton value="pgo_ab12cd34" ariaLabel="Copiar token" />
                }
              />
            </Stack>
          </SectionCard>
        </SimpleGrid>
      </Stack>
    </>
  );
}

export default {
  id: "cards",
  title: "Cards",
  group: "layout",
  components: ["SectionCard", "InfoRow"],
  description: "Superfícies de conteúdo e pares de rótulo e valor.",
  rule: "Use a variante sunken para uma área interna e InfoRow para os valores somente de leitura.",
  order: 60,
  Preview: CardSection,
} satisfies CatalogEntry;
