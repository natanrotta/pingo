import { defineCatalogEntry, editable } from "../catalog";
import { useState } from "react";
import { CodeView as BaseCodeView } from "./CodeView";

const CodeView = editable(BaseCodeView, {
  ariaLabel: "text",
  isInvalid: false,
});

function Example({
  initial,
  ...props
}: Omit<React.ComponentProps<typeof CodeView>, "value" | "onChange"> & {
  initial: string;
}) {
  const [value, setValue] = useState<string>(initial);
  return <CodeView {...props} value={value} onChange={setValue} />;
}

export const codeViewCatalog = defineCatalogEntry({
  id: "code-view",
  name: "Editor de código",
  group: "forms",
  components: ["CodeView"],
  description: "Edição de HTML com linhas numeradas e realce de sintaxe.",
  preview: "block",
  example: {
    name: "CodeView · props",
    render: () => (
      <Example initial="<p>Olá!</p>" ariaLabel="HTML" minH="10rem" />
    ),
  },
  variants: [],
  states: [
    {
      name: "Com erro",
      render: () => <Example initial="<p" ariaLabel="HTML" isInvalid />,
    },
  ],
  rules: {
    do: ["Associe o campo inválido à mensagem que explica a correção."],
  },
});
