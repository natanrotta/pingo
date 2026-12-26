import { Button, Flex, Text, useDisclosure } from "@chakra-ui/react";
import { FiPlus, FiX } from "@/shared/components/icons";
import { AppModal } from "@/shared/components/ui/AppModal";
import { ConfirmDialog } from "@/shared/components/ui/ConfirmDialog";
import { useNotify } from "@/shared/hooks/useNotify";
import type { CatalogEntry } from "@/shared/components/catalog/entry";

function OverlaySection() {
  const modal = useDisclosure();
  const confirm = useDisclosure();
  const typedConfirm = useDisclosure();
  const { showSuccess, showInfo, showWarning, showError } = useNotify();

  return (
    <>
      <Flex gap={3} wrap="wrap">
        <Button size="sm" variant="outline" onClick={modal.onOpen}>
          Abrir modal
        </Button>
        <Button size="sm" variant="outline" onClick={confirm.onOpen}>
          Abrir confirmação
        </Button>
        <Button size="sm" variant="outline" onClick={typedConfirm.onOpen}>
          Abrir confirmação digitada
        </Button>
        <Button
          size="sm"
          variant="ghost"
          onClick={() => showSuccess("Salvo com sucesso")}
        >
          Toast success
        </Button>
        <Button
          size="sm"
          variant="ghost"
          onClick={() => showInfo("Informação")}
        >
          Toast info
        </Button>
        <Button
          size="sm"
          variant="ghost"
          onClick={() => showWarning("Atenção")}
        >
          Toast warning
        </Button>
        <Button
          size="sm"
          variant="ghost"
          onClick={() =>
            showError(new Error("Algo deu errado"), "Algo deu errado")
          }
        >
          Toast error
        </Button>
      </Flex>
      <AppModal
        isOpen={modal.open}
        onClose={modal.onClose}
        title="Novo dispositivo"
        description="Um nome para reconhecer o número."
        primaryActionLabel="Criar"
        primaryActionIcon={<FiPlus aria-hidden />}
        cancelActionIcon={<FiX aria-hidden />}
        onPrimaryAction={modal.onClose}
      >
        <Text>Conteúdo do modal.</Text>
      </AppModal>
      <ConfirmDialog
        isOpen={confirm.open}
        onClose={confirm.onClose}
        onConfirm={confirm.onClose}
        title="Excluir dispositivo?"
        description="Esta ação não pode ser desfeita."
      />
      <ConfirmDialog
        isOpen={typedConfirm.open}
        onClose={typedConfirm.onClose}
        onConfirm={typedConfirm.onClose}
        title="Excluir Dados da empresa?"
        description="12 contatos vão perder os dados."
        typeToConfirm="Dados da empresa"
      />
    </>
  );
}

export default {
  id: "overlays",
  title: "Sobreposições",
  group: "sobreposicoes",
  components: ["AppModal", "ConfirmDialog"],
  description:
    "Formulários modais, confirmação simples ou digitada e notificações.",
  rule: "Use confirmação digitada para ações de alto impacto. O foco inicial deve favorecer o cancelamento.",
  order: 130,
  Preview: OverlaySection,
} satisfies CatalogEntry;
