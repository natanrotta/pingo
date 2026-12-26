import { Flex } from "@chakra-ui/react";
import { DEVICE_TYPES } from "@pingo/shared-types";
import { FiGrid } from "@/shared/components/icons";
import { StatusBadge } from "@/shared/components/ui/StatusBadge";
import { ToneTile } from "@/shared/components/ui/ToneTile";
import { PageIconTile } from "@/shared/components/ui/PageIconTile";
import { DeviceTypeIcon } from "@/shared/components/ui/DeviceTypeIcon";
import {
  editable,
  sample,
  type CatalogEntry,
} from "@/shared/components/catalog/entry";

const STATUSES = ["success", "info", "warning", "error", "neutral"] as const;

function BadgeSection() {
  return (
    <>
      <Flex gap={2} wrap="wrap">
        {STATUSES.map((status) => (
          <StatusBadge key={status} status={status} label={status} />
        ))}
      </Flex>
      <Flex gap={4} wrap="wrap" align="center" mt={4}>
        {DEVICE_TYPES.map((type) => (
          <DeviceTypeIcon key={type} type={type} showLabel />
        ))}
        {DEVICE_TYPES.map((type) => (
          <DeviceTypeIcon key={type} type={type} boxSize={8} />
        ))}
      </Flex>
      <Flex gap={2} wrap="wrap" align="center" mt={4}>
        {STATUSES.map((tone) => (
          <ToneTile key={tone} icon={FiGrid} tone={tone} />
        ))}
      </Flex>
      <Flex gap={2} wrap="wrap" align="center" mt={4}>
        <PageIconTile icon={FiGrid} />
      </Flex>
    </>
  );
}

const Tile = editable(ToneTile, { tone: STATUSES });
const Channel = editable(DeviceTypeIcon, {
  type: DEVICE_TYPES,
  showLabel: false,
  boxSize: { min: 3, max: 12 },
});

export default {
  example: sample("ToneTile · props", () => <Tile icon={FiGrid} tone="info" />),
  variants: [
    sample("Canal", () => <Channel type="WHATSAPP" showLabel />),
    sample("Sucesso", () => <Tile icon={FiGrid} tone="success" />),
  ],
  states: [
    sample("Atenção", () => <Tile icon={FiGrid} tone="warning" />),
    sample("Erro", () => <Tile icon={FiGrid} tone="error" />),
  ],
  id: "badges",
  title: "Ícones de status",
  group: "dados",
  components: ["ToneTile", "DeviceTypeIcon", "PageIconTile"],
  description: "Ícones para canais, estados e títulos de página.",
  rule: "Combine a cor com um texto que identifique o estado.",
  order: 40,
  Preview: BadgeSection,
} satisfies CatalogEntry;
