import { useRef, useState } from "react";
import { Box, Button, Flex, SimpleGrid, Stack, Text } from "@chakra-ui/react";
import { FiGrid, FiInbox } from "@/shared/components/icons";
import { EmptyState } from "@/shared/components/ui/EmptyState";
import { PageIconTile } from "@/shared/components/ui/PageIconTile";
import { useCascade } from "@/shared/lib/motion";
import { StyleguideLabel } from "./StyleguideLabel";
import { StyleguideSection } from "./StyleguideSection";

const CASCADE_ITEMS = ["Primeiro", "Segundo", "Terceiro", "Quarto"];

/**
 * The motion of the system in one place: the page tile (pop, streak and
 * float), a cascade that can be replayed, and the empty state's living
 * picture in both sizes. The sliding indicators live with their components
 * (tabs, segmented control). All of it stands still under reduced motion.
 */
export function MotionSection() {
  const [round, setRound] = useState(0);
  const listRef = useRef<HTMLDivElement>(null);
  useCascade(listRef, round, (root) => root.children);

  return (
    <StyleguideSection id="motion" title="Movimento">
      <Stack gap={6}>
        <Flex gap={6} align="flex-start" wrap="wrap">
          <Stack gap={2}>
            <StyleguideLabel>Tile da página</StyleguideLabel>
            <PageIconTile icon={FiGrid} />
          </Stack>
          <Stack gap={2} flex="1" minW="240px">
            <Flex align="center" justify="space-between" gap={3}>
              <StyleguideLabel>Cascata (≤ 350 ms)</StyleguideLabel>
              <Button
                size="xs"
                variant="outline"
                onClick={() => setRound((value) => value + 1)}
                data-cy="styleguide-motion-replay"
              >
                Repetir
              </Button>
            </Flex>
            <Stack ref={listRef} gap={2}>
              {CASCADE_ITEMS.map((item) => (
                <Box
                  key={item}
                  px={3}
                  py={2}
                  borderRadius="md"
                  borderWidth="1px"
                  borderColor="border.subtle"
                  bg="bg.surface"
                >
                  <Text fontSize="sm">{item}</Text>
                </Box>
              ))}
            </Stack>
          </Stack>
        </Flex>
        <SimpleGrid columns={{ base: 1, md: 2 }} gap={6}>
          <EmptyState
            icon={FiInbox}
            title="Nada por aqui ainda"
            description="O estado vazio respira, gira e brilha devagar."
            actionLabel="Criar"
            onAction={() => {}}
          />
          <EmptyState
            title="Nenhum resultado"
            description="A versão compacta, para um filtro sem resultado."
            actionLabel="Limpar filtros"
            onAction={() => {}}
            size="sm"
          />
        </SimpleGrid>
      </Stack>
    </StyleguideSection>
  );
}
