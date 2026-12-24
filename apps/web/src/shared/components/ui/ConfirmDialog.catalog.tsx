import { defineCatalogEntry, editable } from "../catalog";
import { useState } from "react";
import { Button } from "@chakra-ui/react";
import { ConfirmDialog as BaseConfirmDialog } from "./ConfirmDialog";

const ConfirmDialog = editable(BaseConfirmDialog, {
  title: "text",
  description: "text",
  confirmLabel: "text",
  cancelLabel: "text",
  isDanger: true,
});

function Example() {
  const [open, setOpen] = useState(false);
  const close = () => setOpen(false);
  return (
    <>
      <Button variant="outline" onClick={() => setOpen(true)}>
        Abrir confirmação
      </Button>
      <ConfirmDialog
        isOpen={open}
        onClose={close}
        title="Excluir dispositivo?"
        description="A conexão será encerrada."
        confirmLabel="Excluir"
        isDanger
        onConfirm={close}
      />
    </>
  );
}

export const confirmDialogCatalog = defineCatalogEntry({
  id: "confirm-dialog",
  name: "Confirmação",
  group: "overlays",
  components: ["ConfirmDialog"],
  description: "Pede uma decisão antes de concluir uma ação.",
  example: { name: "ConfirmDialog · props", render: () => <Example /> },
  variants: [],
  rules: {
    do: ["Explique a consequência e dê à confirmação um verbo específico."],
  },
});
