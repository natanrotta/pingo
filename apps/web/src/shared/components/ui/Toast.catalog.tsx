import { defineCatalogEntry, editable } from "../catalog";
import { Button } from "@chakra-ui/react";
import { useNotify } from "@/shared/hooks/useNotify";

function Notification({
  tone,
  message,
}: {
  tone: "info" | "warning" | "success" | "error";
  message: string;
}) {
  const { showSuccess, showWarning, showInfo, showError } = useNotify();
  const show = {
    success: showSuccess,
    warning: showWarning,
    info: showInfo,
    error: (text: string) => showError(new Error(text)),
  };
  return (
    <Button variant="outline" onClick={() => show[tone](message)}>
      Mostrar notificação
    </Button>
  );
}

const Example = editable(
  Notification,
  { tone: ["info", "warning", "success", "error"], message: "text" },
  { scenario: true },
);

export const toastCatalog = defineCatalogEntry({
  id: "toast",
  name: "Notificação temporária",
  group: "feedback",
  components: ["useNotify"],
  description: "Confirma uma operação sem interromper a tarefa.",
  example: {
    name: "Toast · props",
    render: () => <Example tone="success" message="Alterações salvas" />,
  },
  variants: [
    {
      name: "Informação",
      render: () => <Example tone="info" message="Envio em andamento" />,
    },
    {
      name: "Aviso",
      render: () => <Example tone="warning" message="Cota próxima do limite" />,
    },
    {
      name: "Erro",
      render: () => <Example tone="error" message="Falha ao salvar" />,
    },
  ],
  rules: {
    do: [
      "Use uma mensagem curta e mantenha erros de formulário junto ao campo.",
    ],
  },
});
