import { useState } from "react";
import { Box, Stack } from "@chakra-ui/react";
import { CodeView } from "@/shared/components/ui/CodeView";
import { StyleguideLabel } from "@/shared/components/catalog/StyleguideLabel";
import {
  editable,
  sample,
  type CatalogEntry,
} from "@/shared/components/catalog/entry";

function Code() {
  const [html, setHtml] = useState(
    "<table>\n  <tr>\n    <td>Oi!</td>\n  </tr>\n</table>",
  );
  return (
    <Stack gap={3}>
      <StyleguideLabel>Código com numeração de linhas</StyleguideLabel>
      <Box maxW="560px">
        <CodeView
          value={html}
          onChange={setHtml}
          ariaLabel="HTML"
          minH="160px"
        />
      </Box>
    </Stack>
  );
}

const Editor = editable(
  CodeView,
  { value: "text", ariaLabel: "text", isInvalid: false },
  { bind: { value: "onChange" } },
);
function CodeExample({
  initial,
  invalid = false,
}: {
  initial: string;
  invalid?: boolean;
}) {
  const [text, set] = useState(initial);
  return (
    <Editor
      value={text}
      onChange={set}
      ariaLabel="Código HTML"
      minH="8rem"
      isInvalid={invalid}
    />
  );
}

export default {
  preview: "block",
  example: sample("CodeView · props", () => (
    <CodeExample initial="<strong>Olá!</strong>" />
  )),
  variants: [sample("Vazio", () => <CodeExample initial="" />)],
  states: [sample("Inválido", () => <CodeExample initial="<span" invalid />)],
  id: "code",
  title: "Editor de código",
  group: "formularios",
  components: ["CodeView"],
  description: "HTML com linhas numeradas.",
  rule: "Use o editor para código. Para texto com formatação, escolha RichTextField.",
  order: 107,
  Preview: Code,
} satisfies CatalogEntry;
