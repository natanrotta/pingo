import { defineCatalogEntry, editable } from "../catalog";
import { DEVICE_TYPES } from "@pingo/shared-types";
import { DeviceTypeIcon as BaseDeviceTypeIcon } from "./DeviceTypeIcon";

const DeviceTypeIcon = editable(BaseDeviceTypeIcon, {
  type: DEVICE_TYPES,
  showLabel: false,
  boxSize: { min: 3, max: 16 },
});

export const deviceTypeIconCatalog = defineCatalogEntry({
  id: "device-type-icon",
  name: "Ícone do canal",
  group: "media",
  components: ["DeviceTypeIcon"],
  description: "Identifica o serviço usado por um dispositivo.",
  example: {
    name: "DeviceTypeIcon · props",
    render: () => <DeviceTypeIcon type="WHATSAPP" showLabel />,
  },
  variants: [
    {
      name: "API oficial",
      render: () => <DeviceTypeIcon type="WHATSAPP_OFFICIAL" showLabel />,
    },
    {
      name: "Instagram",
      render: () => <DeviceTypeIcon type="INSTAGRAM" boxSize={8} />,
    },
  ],
  rules: {
    do: ["Mostre o nome quando o símbolo não bastar para distinguir o canal."],
  },
});
