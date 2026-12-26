import { useState } from "react";
import { Flex, Stack } from "@chakra-ui/react";
import { CountBadge } from "@/shared/components/ui/CountBadge";
import { StatusBadge } from "@/shared/components/ui/StatusBadge";
import { Tag } from "@/shared/components/ui/Tag";
import { FiCode } from "@/shared/components/icons";
import { StyleguideLabel } from "@/shared/components/catalog/StyleguideLabel";
import {
  editable,
  sample,
  type CatalogEntry,
} from "@/shared/components/catalog/entry";

function PillsAndTags() {
  const [tags, setTags] = useState(["Oficial", "QR", "Instagram"]);
  return (
    <Stack gap={3}>
      <StyleguideLabel>Pílulas, tags e contadores</StyleguideLabel>
      <Flex gap={2} wrap="wrap" align="center">
        <StatusBadge status="success" label="Conectado" isLive />
        <StatusBadge status="info" label="Pareando" isPending />
        <StatusBadge status="scheduled" label="Agendada" />
        <StatusBadge status="warning" label="Atenção (violeta)" />
        <StatusBadge status="error" label="Falhou" />
        <StatusBadge status="neutral" label="Sem ponto" hideDot />
      </Flex>
      <Flex gap={2} wrap="wrap" align="center">
        {tags.map((tag) => (
          <Tag
            key={tag}
            onRemove={() =>
              setTags((current) => current.filter((item) => item !== tag))
            }
          >
            {tag}
          </Tag>
        ))}
        <Tag icon={<FiCode />}>sem remoção</Tag>
        <CountBadge count={3} />
        <CountBadge count={128} />
        <CountBadge count={12} variant="subtle" />
      </Flex>
    </Stack>
  );
}

const Pill = editable(StatusBadge, {
  label: "text",
  status: ["success", "info", "scheduled", "warning", "error", "neutral"],
  isPending: false,
  isLive: false,
  hideDot: false,
});
const Label = editable(Tag, { children: "text" });
const Count = editable(CountBadge, {
  count: { min: 0, max: 999 },
  max: { min: 1, max: 999 },
  variant: ["solid", "subtle"],
});

export default {
  avoid: "Não dependa apenas da cor para comunicar um estado.",

  example: sample("StatusBadge · props", () => (
    <Pill label="Conectado" status="success" />
  )),
  variants: [
    sample("Com ponto", () => (
      <>
        <Pill status="info" label="Enviado" />
        <Pill status="success" label="Ativo" isLive />
      </>
    )),
    sample("Sem ponto", () => (
      <Pill status="neutral" label="Rascunho" hideDot />
    )),
    sample("Agendado", () => <Pill status="scheduled" label="Agendada" />),
    sample("Etiqueta", () => <Label>Oficial</Label>),
    sample("Contador", () => <Count count={120} max={99} variant="solid" />),
  ],
  states: [
    sample("Em andamento", () => (
      <Pill status="info" label="Pareando" isPending />
    )),
    sample("Falha", () => <Pill status="error" label="Falhou" />),
  ],
  id: "tags",
  title: "Status, tags e contadores",
  group: "dados",
  components: ["StatusBadge", "Tag", "CountBadge"],
  description: "Sinalização de estado, categorias removíveis e totais.",
  rule: "Use StatusBadge para um estado, Tag para uma categoria e CountBadge para quantidades.",
  order: 100,
  Preview: PillsAndTags,
} satisfies CatalogEntry;
