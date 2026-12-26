import { FormField } from "../forms/FormField";
import { SwitchRow } from "../forms/SwitchRow";
import { useState } from "react";
import { Flex, Stack } from "@chakra-ui/react";
import { CountBadge } from "@/shared/components/ui/CountBadge";
import { StatusBadge } from "@/shared/components/ui/StatusBadge";
import { Tag } from "@/shared/components/ui/Tag";
import { FiCode } from "@/shared/components/icons";
import { StyleguideLabel } from "@/shared/components/catalog/StyleguideLabel";
import type { CatalogEntry } from "@/shared/components/catalog/entry";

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

function EditBadge() {
  const [label, setLabel] = useState("Conectado");
  const [live, setLive] = useState(true);
  const [dot, setDot] = useState(true);
  return (
    <Stack gap="4">
      <Flex justify="center" py="6">
        <StatusBadge
          label={label}
          status="success"
          isLive={live}
          hideDot={!dot}
        />
      </Flex>
      <FormField label="Rótulo" value={label} onChange={setLabel} />
      <SwitchRow
        isFlush
        label="Mostrar ponto"
        checked={dot}
        onChange={setDot}
      />
      <SwitchRow
        isFlush
        label="Ao vivo"
        checked={live}
        onChange={setLive}
        isDisabled={!dot}
      />
    </Stack>
  );
}

export default {
  id: "tags",
  title: "Status, tags e contadores",
  group: "dados",
  components: ["StatusBadge", "Tag", "CountBadge"],
  description: "Sinalização de estado, categorias removíveis e totais.",
  rule: "Use StatusBadge para um estado, Tag para uma categoria e CountBadge para quantidades.",
  order: 100,
  Preview: PillsAndTags,
  Playground: EditBadge,
} satisfies CatalogEntry;
