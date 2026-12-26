import { useState } from "react";
import { Box, Stack } from "@chakra-ui/react";
import { CodeView } from "@/shared/components/ui/CodeView";
import { StyleguideLabel } from "@/shared/components/catalog/StyleguideLabel";
import type { CatalogEntry } from "@/shared/components/catalog/entry";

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

export default {
  id: "code",
  title: "Editor de código",
  group: "formularios",
  components: ["CodeView"],
  description: "HTML com linhas numeradas.",
  rule: "Use o editor para código. Para texto com formatação, escolha RichTextField.",
  order: 107,
  Preview: Code,
} satisfies CatalogEntry;
