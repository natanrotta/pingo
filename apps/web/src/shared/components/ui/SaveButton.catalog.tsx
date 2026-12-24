import { defineCatalogEntry, editable } from "../catalog";
import { useState } from "react";
import { SaveButton as BaseSaveButton } from "./SaveButton";

const SaveButton = editable(BaseSaveButton, {
  label: "text",
  isDirty: false,
  isSaving: false,
});

function Example() {
  const [dirty, setDirty] = useState(true);
  return (
    <SaveButton
      label="Salvar alterações"
      isDirty={dirty}
      isSaving={false}
      onClick={() => setDirty(false)}
    />
  );
}

export const saveButtonCatalog = defineCatalogEntry({
  id: "save-button",
  name: "Salvar",
  group: "actions",
  components: ["SaveButton"],
  description: "Mostra quando existem alterações para salvar.",
  example: { name: "SaveButton · props", render: () => <Example /> },
  variants: [],
  states: [
    {
      name: "Sem alterações",
      render: () => (
        <SaveButton
          isDirty={false}
          isSaving={false}
          onClick={() => undefined}
        />
      ),
    },
    {
      name: "Salvando",
      render: () => <SaveButton isDirty isSaving onClick={() => undefined} />,
    },
  ],
  rules: { do: ["Vincule isDirty às mudanças do formulário."] },
});
