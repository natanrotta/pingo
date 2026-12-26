import { useState } from "react";
import type { AccountEventType } from "@pingo/shared-types";
import { SimpleGrid, Stack } from "@chakra-ui/react";
import { CheckboxField } from "@/shared/components/forms/CheckboxField";
import { Switch } from "@/components/ui/switch";
import { EventTypesField } from "@/shared/components/forms/EventTypesField";
import { FormField } from "@/shared/components/forms/FormField";
import { PasswordField } from "@/shared/components/forms/PasswordField";
import { PasswordStrengthIndicator } from "@/shared/components/forms/PasswordStrengthIndicator";
import { ScopeField } from "@/shared/components/forms/ScopeField";
import { SelectField } from "@/shared/components/forms/SelectField";
import { SwitchRow } from "@/shared/components/forms/SwitchRow";
import { NumberField } from "@/shared/components/forms/NumberField";
import { TextAreaField } from "@/shared/components/forms/TextAreaField";
import type { CatalogEntry } from "@/shared/components/catalog/entry";

function FieldSection() {
  const [isChecked, setIsChecked] = useState(true);
  const [chosen, setChosen] = useState<string[]>([]);
  const [heard, setHeard] = useState<AccountEventType[]>(["deal.won"]);
  const [name, setName] = useState("Dispositivo principal");
  const [password, setPassword] = useState("Abc123!x");
  const [kind, setKind] = useState("text");
  const [count, setCount] = useState(3);
  const [notes, setNotes] = useState("");

  return (
    <>
      <SimpleGrid columns={{ base: 1, md: 2 }} gap={4}>
        <FormField label="Padrão" value={name} onChange={setName} />
        <FormField
          label="Com ajuda"
          value=""
          onChange={() => {}}
          placeholder="https://"
          helperText="Texto de apoio abaixo do campo."
        />
        <FormField
          label="Com erro"
          value="abc"
          onChange={() => {}}
          error="Formato inválido."
        />
        <FormField
          label="Desabilitado"
          value="somente leitura"
          onChange={() => {}}
          disabled
        />
        <Stack gap={2}>
          <PasswordField
            label="Senha"
            value={password}
            onChange={setPassword}
          />
          <PasswordStrengthIndicator password={password} />
        </Stack>
        <SelectField
          label="Seleção"
          value={kind}
          onChange={setKind}
          options={[
            { value: "text", label: "Texto" },
            { value: "image", label: "Imagem" },
          ]}
        />
        <NumberField label="Número" value={count} onChange={setCount} />
        <TextAreaField
          label="Texto longo"
          value={notes}
          onChange={setNotes}
          placeholder="Escreva algo…"
          helperText="Até 4096 caracteres."
        />
        <CheckboxField
          label="Opção"
          description="Uma linha que explica a opção."
          checked={isChecked}
          onChange={setIsChecked}
        />
        <Switch
          colorPalette="gray"
          checked={isChecked}
          onCheckedChange={({ checked }) => setIsChecked(checked)}
        >
          Interruptor
        </Switch>
        <SwitchRow
          isFlush
          label="Linha com interruptor"
          hint="Uma linha que explica o que ela liga."
          checked={isChecked}
          onChange={setIsChecked}
        />
        <ScopeField
          label="Tudo ou uma escolha"
          allLabel="Tudo"
          selectedLabel="Só o escolhido"
          scope={isChecked ? "selected" : "all"}
          onScopeChange={(scope) => setIsChecked(scope === "selected")}
          options={[
            { id: "a", label: "Primeira" },
            { id: "b", label: "Segunda" },
          ]}
          isError={false}
          loadError="Não foi possível carregar."
          deletedNotice="Uma escolha foi apagada."
          value={chosen}
          onChange={setChosen}
        />
        <EventTypesField
          options={["deal.won", "deal.lost", "chat.started"]}
          value={heard}
          onChange={setHeard}
        />
      </SimpleGrid>
    </>
  );
}

export default {
  id: "fields",
  title: "Campos",
  group: "formularios",
  components: [
    "FormField",
    "PasswordField",
    "PasswordStrengthIndicator",
    "SelectField",
    "NumberField",
    "TextAreaField",
    "CheckboxField",
    "ScopeField",
    "EventTypesField",
    "OptionGroupHeader",
  ],
  description: "Entradas de texto, senha, número e seleção.",
  rule: "Associe o erro ao campo. Quando houver erro, mostre a orientação de correção no lugar da ajuda.",
  order: 50,
  Preview: FieldSection,
} satisfies CatalogEntry;
