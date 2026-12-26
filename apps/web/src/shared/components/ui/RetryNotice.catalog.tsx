import { useState } from "react";
import { Stack, Text } from "@chakra-ui/react";
import {
  editable,
  sample,
  type CatalogEntry,
} from "@/shared/components/catalog/entry";
import { FailedDeliveryRow } from "./FailedDeliveryRow";
import { LoadingIndicator } from "./LoadingIndicator";
import { RetryNotice } from "./RetryNotice";

function Recovery() {
  const [retried, setRetried] = useState(false);
  const [resent, setResent] = useState(false);
  return (
    <Stack gap="4">
      <LoadingIndicator size="sm" muted />
      {retried ? (
        <Text role="status">Dados atualizados.</Text>
      ) : (
        <RetryNotice
          title="Falha ao carregar"
          description="Confira sua conexão."
          retryLabel="Tentar novamente"
          onRetry={() => setRetried(true)}
        />
      )}
      {resent ? (
        <Text role="status">Evento reenviado.</Text>
      ) : (
        <ul>
          <FailedDeliveryRow
            title="Entrega de webhook"
            summary="Três tentativas sem resposta"
            resendLabel="Reenviar"
            onResend={() => setResent(true)}
            isResending={false}
            isDisabled={false}
          />
        </ul>
      )}
    </Stack>
  );
}

const Retry = editable(RetryNotice, {
  title: "text",
  description: "text",
  retryLabel: "text",
  disabled: false,
});
function RetryExample({ blocked = false }: { blocked?: boolean }) {
  const [retried, setRetried] = useState(false);
  return retried ? (
    <Text role="status">Dados atualizados.</Text>
  ) : (
    <Retry
      title="Falha ao carregar"
      description="Confira sua conexão."
      retryLabel="Tentar novamente"
      disabled={blocked}
      onRetry={() => setRetried(true)}
    />
  );
}
const Loading = editable(LoadingIndicator, {
  size: ["xs", "sm", "md", "lg"],
  muted: false,
});

export default {
  preview: "block",
  example: sample("RetryNotice · props", () => <RetryExample />),
  variants: [sample("Indicador", () => <Loading size="sm" muted />)],
  states: [sample("Aguardando nova tentativa", () => <RetryExample blocked />)],
  id: "retry",
  title: "Carregamento e recuperação",
  group: "feedback",
  order: 170,
  components: ["RetryNotice", "LoadingIndicator", "FailedDeliveryRow"],
  description: "Espera, nova tentativa de leitura e reenvio de uma entrega.",
  rule: "Use o indicador decorativo somente ao lado de uma mensagem de carregamento. Mantenha os dados já carregados durante a recuperação.",
  Preview: Recovery,
} satisfies CatalogEntry;
