import { defineCatalogEntry, editable } from "../catalog";

import { LanguageFlag as BaseLanguageFlag } from "./LanguageFlag";

const LanguageFlag = editable(BaseLanguageFlag, {
  language: ["pt-BR", "en", "es"],
});

export const languageFlagCatalog = defineCatalogEntry({
  id: "language-flag",
  name: "Bandeira de idioma",
  group: "media",
  components: ["LanguageFlag"],
  description: "Identifica visualmente o idioma da interface.",
  example: {
    name: "LanguageFlag · props",
    render: () => <LanguageFlag language="pt-BR" />,
  },
  variants: [
    { name: "Inglês", render: () => <LanguageFlag language="en" /> },
    { name: "Espanhol", render: () => <LanguageFlag language="es" /> },
  ],
  rules: { do: ["Mantenha um rótulo legível ao lado da bandeira."] },
});
