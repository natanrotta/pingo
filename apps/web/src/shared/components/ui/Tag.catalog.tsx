import { defineCatalogEntry, editable } from "../catalog";
import { Button } from "@chakra-ui/react";
import { useState } from "react";
import { Tag as BaseTag } from "./Tag";

const Tag = editable(BaseTag, { children: "text", removeLabel: "text" });

function Example() {
  const [removed, setRemoved] = useState(false);
  if (removed)
    return (
      <Button variant="outline" onClick={() => setRemoved(false)}>
        Restaurar etiqueta
      </Button>
    );
  return <Tag onRemove={() => setRemoved(true)}>Instagram</Tag>;
}

export const tagCatalog = defineCatalogEntry({
  id: "tag",
  name: "Etiqueta",
  group: "data",
  components: ["Tag"],
  description: "Representa uma categoria ou um filtro escolhido.",
  example: { name: "Tag · props", render: () => <Tag children="Oficial" /> },
  variants: [{ name: "Removível", render: () => <Example /> }],
  rules: {
    do: ["Ofereça remoção apenas quando a seleção puder ser alterada."],
  },
});
