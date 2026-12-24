import { defineCatalogEntry, editable } from "../catalog";
import { useState } from "react";
import { Button } from "@chakra-ui/react";
import { AppDrawer as BaseAppDrawer } from "./AppDrawer";

const AppDrawer = editable(BaseAppDrawer, {
  title: "text",
  children: "text",
  size: ["xs", "sm", "md", "lg"],
});

function Example() {
  const [open, setOpen] = useState(false);
  const close = () => setOpen(false);
  return (
    <>
      <Button variant="outline" onClick={() => setOpen(true)}>
        Abrir gaveta
      </Button>
      <AppDrawer
        isOpen={open}
        onClose={close}
        title="Detalhes"
        children="Dispositivo de vendas"
        size="sm"
      />
    </>
  );
}

export const appDrawerCatalog = defineCatalogEntry({
  id: "app-drawer",
  name: "Gaveta",
  group: "overlays",
  components: ["AppDrawer"],
  description: "Abre detalhes ao lado do conteúdo principal.",
  example: { name: "AppDrawer · props", render: () => <Example /> },
  variants: [],
  rules: { do: ["Preserve o contexto da lista ao consultar um item."] },
});
