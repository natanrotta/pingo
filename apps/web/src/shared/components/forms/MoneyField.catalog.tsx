import { useState } from "react";
import { Stack } from "@chakra-ui/react";
import {
  editable,
  sample,
  type CatalogEntry,
} from "@/shared/components/catalog/entry";
import { MoneyField } from "./MoneyField";
import { RichTextField } from "./RichTextField";
import { FieldError } from "./FieldError";

function Editors() {
  const [amount, setAmount] = useState<number | null>(12345);
  const [html, setHtml] = useState<string | null>(
    "<p>Olá, <strong>Ana</strong>!</p>",
  );
  return (
    <Stack gap="4">
      <MoneyField
        label="Valor do negócio"
        value={amount}
        max={9999999}
        onChange={setAmount}
      />
      <RichTextField
        label="Descrição"
        value={html}
        onChange={setHtml}
        maxLength={500}
      />
      <FieldError>Selecione ao menos um responsável.</FieldError>
    </Stack>
  );
}

const Money = editable(
  MoneyField,
  {
    label: "text",
    value: { min: 0, max: 9999999 },
    helperText: "text",
    error: "text",
    required: false,
  },
  { bind: { value: "onChange" } },
);
function Amount({
  initial,
  error,
}: {
  initial: number | null;
  error?: string;
}) {
  const [amount, setAmount] = useState(initial);
  return (
    <Money
      label="Valor do negócio"
      value={amount}
      max={9999999}
      onChange={setAmount}
      error={error}
    />
  );
}
const Rich = editable(RichTextField, {
  label: "text",
  maxLength: { min: 20, max: 2000 },
});
function Notes() {
  const [html, setHtml] = useState<string | null>(
    "<p>Olá, <strong>Ana</strong>!</p>",
  );
  return (
    <Rich label="Descrição" value={html} onChange={setHtml} maxLength={500} />
  );
}

export default {
  preview: "block",
  example: sample("MoneyField · props", () => <Amount initial={12345} />),
  variants: [sample("Texto formatado", () => <Notes />)],
  states: [
    sample("Vazio", () => <Amount initial={null} />),
    sample("Erro", () => (
      <Amount initial={0} error="Informe um valor positivo." />
    )),
  ],
  id: "editors",
  title: "Moeda e texto formatado",
  group: "formularios",
  order: 150,
  components: ["MoneyField", "RichTextField", "FieldError"],
  description:
    "Edição de valores monetários, conteúdo formatado e erros de campos compostos.",
  rule: "Armazene valores em centavos. Use null para um valor vazio e FieldError quando o controle composto não tiver um erro próprio.",
  Preview: Editors,
} satisfies CatalogEntry;
