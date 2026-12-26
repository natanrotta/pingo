import { Box, Flex } from "@chakra-ui/react";
import {
  editable,
  sample,
  type CatalogEntry,
} from "@/shared/components/catalog/entry";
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

const Header = editable(PageHeader, { title: "text", description: "text" });
function HeadingExample({ brand = false }: { brand?: boolean }) {
  return (
    <Box px="6" pt="6">
      <Header
        title="Dispositivos"
        description="Gerencie as conexões da sua equipe."
        leading={brand ? <BrandMark decorative /> : undefined}
      />
    </Box>
  );
}

export default {
  preview: "block",
  example: sample("PageHeader · props", () => <HeadingExample />),
  variants: [sample("Com marca", () => <HeadingExample brand />)],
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
