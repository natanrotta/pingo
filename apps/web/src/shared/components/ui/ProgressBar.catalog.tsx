import { useState } from "react";
import { Box, Button, Flex, Stack } from "@chakra-ui/react";
import { ProgressBar } from "@/shared/components/ui/ProgressBar";
import { RingProgress } from "@/shared/components/ui/RingProgress";
import { Stepper } from "@/shared/components/ui/Stepper";
import { StyleguideLabel } from "@/shared/components/catalog/StyleguideLabel";
import type { CatalogEntry } from "@/shared/components/catalog/entry";

/** Progress: the ring of a campaign in each tone, the bar of a quota, the
 *  steps of a flow in a modal. */
function Progress() {
  const [step, setStep] = useState(1);
  return (
    <Stack gap={3}>
      <StyleguideLabel>Progresso: anel, barra e etapas</StyleguideLabel>
      <Flex gap={4} wrap="wrap" align="center">
        <RingProgress value={0} tone="neutral" ariaLabel="Rascunho" />
        <RingProgress value={0.4} tone="info" ariaLabel="Enviando" />
        <RingProgress value={0.6} tone="warning" ariaLabel="Pausada" />
        <RingProgress value={1} tone="success" ariaLabel="Concluída" />
        <RingProgress value={0.3} tone="error" ariaLabel="Cancelada" />
        <Box w="120px">
          <ProgressBar value={0.37} tone="success" ariaLabel="Cota de hoje" />
        </Box>
        <Box w="120px">
          <ProgressBar value={0.6} ariaLabel="Envio" />
        </Box>
      </Flex>
      <Stepper
        steps={["Configuração", "Contatos", "Resumo"]}
        current={step}
        ariaLabel="Etapas"
        onStepClick={setStep}
      />
      <Flex gap={2}>
        <Button
          size="xs"
          variant="outline"
          onClick={() => setStep((s) => Math.max(0, s - 1))}
        >
          Voltar
        </Button>
        <Button
          size="xs"
          variant="outline"
          onClick={() => setStep((s) => Math.min(2, s + 1))}
        >
          Continuar
        </Button>
      </Flex>
    </Stack>
  );
}

export default {
  id: "progress",
  title: "Progresso e etapas",
  group: "feedback",
  components: ["RingProgress", "ProgressBar", "Stepper"],
  description: "Andamento de campanhas, cotas e fluxos em etapas.",
  rule: "Passe uma fração de 0 a 1 para as barras e os anéis. Nomeie a métrica.",
  order: 106,
  Preview: Progress,
} satisfies CatalogEntry;
