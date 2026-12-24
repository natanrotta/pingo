import { defineCatalogEntry, editable } from "../catalog";
import { useState } from "react";
import { LanguageSelector as BaseLanguageSelector } from "./LanguageSelector";

const LanguageSelector = editable(
  BaseLanguageSelector,
  {
    language: ["pt-BR", "en", "es"],
    languages: { items: { code: "text", label: "text" } },
  },
  { bind: { language: "changeLanguage" } },
);

function Example() {
  const [language, setLanguage] = useState("pt-BR");
  return (
    <LanguageSelector
      language={language}
      changeLanguage={async (lang) => setLanguage(lang)}
      languages={[
        { value: "pt-BR", code: "pt-br", flag: "🇧🇷", label: "Português" },
        { value: "en", code: "en", flag: "🇺🇸", label: "English" },
        { value: "es", code: "es", flag: "🇪🇸", label: "Español" },
      ]}
    />
  );
}

export const languageSelectorCatalog = defineCatalogEntry({
  id: "language-selector",
  name: "Seletor de idioma",
  group: "navigation",
  components: ["LanguageSelector"],
  description: "Simula a escolha do idioma sem alterar o perfil.",
  example: { name: "LanguageSelector · props", render: () => <Example /> },
  variants: [],
  rules: { do: ["Identifique cada opção pelo nome no próprio idioma."] },
});
