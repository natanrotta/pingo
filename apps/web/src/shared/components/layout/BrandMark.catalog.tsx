import { Box, Flex } from "@chakra-ui/react";
import type { CatalogEntry } from "../catalog/entry";
import { PageHeader } from "../ui/PageHeader";
import { AppVersion } from "./AppVersion";
import { BrandMark } from "./BrandMark";
import { UnreadDot } from "./UnreadDot";

function Identity() {
  return (
    <Box px="6" pt="6">
      <PageHeader
        title="Pingo"
        leading={<BrandMark decorative />}
        actions={<AppVersion />}
      />
      <Flex position="relative" boxSize="10" borderRadius="lg" bg="bg.backdrop">
        <UnreadDot />
      </Flex>
    </Box>
  );
}

export default {
  id: "shell",
  title: "Marca e estrutura",
  group: "layout",
  order: 190,
  components: [
    "PageHeader",
    "AppVersion",
    "BrandMark",
    "UnreadDot",
    "ShellFrame",
    "CornerStack",
    "BulkProgress",
  ],
  description: "Cabeçalho, versão e indicador de leitura do painel.",
  rule: "ShellFrame organiza a navegação. Use CornerStack para o progresso de tarefas em segundo plano. BulkProgress depende da sessão e dos eventos ao vivo.",
  Preview: Identity,
} satisfies CatalogEntry;
