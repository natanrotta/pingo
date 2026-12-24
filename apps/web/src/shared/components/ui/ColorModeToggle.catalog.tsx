import { defineCatalogEntry, editable } from "../catalog";

import { ColorModeToggle as BaseColorModeToggle } from "./ColorModeToggle";

const ColorModeToggle = editable(BaseColorModeToggle, {
  shape: ["rounded", "pill"],
});

export const colorModeToggleCatalog = defineCatalogEntry({
  id: "color-mode-toggle",
  name: "Seletor de tema",
  group: "navigation",
  components: ["ColorModeToggle"],
  description: "Alterna a aparência de toda a interface.",
  example: {
    name: "ColorModeToggle · props",
    render: () => <ColorModeToggle shape="rounded" />,
  },
  variants: [
    { name: "Cápsula", render: () => <ColorModeToggle shape="pill" /> },
  ],
  rules: {
    do: ["Use o formato arredondado nos ajustes e a cápsula no acesso."],
  },
});
