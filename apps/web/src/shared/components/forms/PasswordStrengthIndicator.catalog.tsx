import { defineCatalogEntry, editable } from "../catalog";

import { PasswordStrengthIndicator as BasePasswordStrengthIndicator } from "./PasswordStrengthIndicator";

const PasswordStrengthIndicator = editable(BasePasswordStrengthIndicator, {
  password: "text",
});

export const passwordStrengthIndicatorCatalog = defineCatalogEntry({
  id: "password-strength-indicator",
  name: "Requisitos da senha",
  group: "feedback",
  components: ["PasswordStrengthIndicator"],
  description: "Indica quais regras a senha já atende.",
  preview: "block",
  example: {
    name: "PasswordStrengthIndicator · props",
    render: () => <PasswordStrengthIndicator password="Abc123!x" />,
  },
  variants: [
    {
      name: "Incompleta",
      render: () => <PasswordStrengthIndicator password="abc" />,
    },
  ],
  rules: { do: ["Acompanhe a digitação sem exibir o texto da senha real."] },
});
