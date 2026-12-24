import { defineCatalogEntry, editable } from "../catalog";
import { useCascade } from "@/shared/lib/motion";
import { useRef, useState } from "react";
import { Stack, Box, Button } from "@chakra-ui/react";

function Demo({ count }: { count: number }) {
  const [round, setRound] = useState(0);
  const list = useRef<HTMLDivElement>(null);
  useCascade(list, round, (root) => root.children);
  return (
    <Stack>
      <Button
        size="sm"
        variant="outline"
        onClick={() => setRound((n) => n + 1)}
      >
        Repetir
      </Button>
      <Stack ref={list}>
        {Array.from({ length: count }, (_, index) => (
          <Box key={index} p={3} bg="bg.surface" borderRadius="md">
            Mensagem {index + 1}
          </Box>
        ))}
      </Stack>
    </Stack>
  );
}

const Example = editable(
  Demo,
  { count: { min: 1, max: 8 } },
  { scenario: true },
);

export const cascadeCatalog = defineCatalogEntry({
  id: "cascade",
  name: "Entrada em cascata",
  group: "motion",
  components: ["useCascade"],
  description: "Anima os itens de uma lista em sequência.",
  preview: "block",
  example: { name: "Cascade · props", render: () => <Example count={4} /> },
  variants: [{ name: "Lista curta", render: () => <Example count={2} /> }],
  rules: {
    do: [
      "Respeite a preferência de movimento reduzido e permita repetir a demonstração.",
    ],
  },
});
