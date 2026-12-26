import type { ComponentType } from "react";

export const groups = {
  fundamentos: "Fundamentos",
  acoes: "Ações",
  formularios: "Formulários",
  feedback: "Feedback",
  dados: "Dados",
  navegacao: "Navegação",
  layout: "Layout",
  sobreposicoes: "Sobreposições",
  conversas: "Conversas",
};

export interface CatalogEntry {
  id: string;
  title: string;
  group: keyof typeof groups;
  components: string[];
  description: string;
  rule: string;
  /** Preserve the gallery sequence used in visual regression tests. */
  order: number;
  Preview: ComponentType;
  /** An optional editable specimen, separate from the fixed comparison. */
  Playground?: ComponentType;
}
