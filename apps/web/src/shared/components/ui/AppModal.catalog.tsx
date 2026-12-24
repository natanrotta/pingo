import { defineCatalogEntry, editable } from "../catalog";
import { useState } from "react";
import { Button } from "@chakra-ui/react";
import { AppModal as BaseAppModal } from "./AppModal";

const AppModal = editable(BaseAppModal, {
  title: "text",
  description: "text",
  primaryActionLabel: "text",
  size: ["sm", "md", "lg", "xl"],
  isPrimaryDisabled: false,
  isPrimaryLoading: false,
});

function Example({ disabled = false }: { disabled?: boolean }) {
  const [open, setOpen] = useState(false);
  const close = () => setOpen(false);
  return (
    <>
      <Button variant="outline" onClick={() => setOpen(true)}>
        Abrir modal
      </Button>
      <AppModal
        isOpen={open}
        onClose={close}
        title="Novo dispositivo"
        description="Identifique este número."
        primaryActionLabel="Criar"
        onPrimaryAction={close}
        children="Dados do dispositivo"
        size="md"
        isPrimaryDisabled={disabled}
      />
    </>
  );
}

export const appModalCatalog = defineCatalogEntry({
  id: "app-modal",
  name: "Modal",
  group: "overlays",
  components: ["AppModal"],
  description: "Concentra uma tarefa curta em uma janela.",
  example: { name: "AppModal · props", render: () => <Example /> },
  variants: [],
  states: [{ name: "Ação indisponível", render: () => <Example disabled /> }],
  rules: { do: ["Nomeie a ação primária com o resultado esperado."] },
});
