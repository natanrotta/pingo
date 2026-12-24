import type { CatalogGroup } from "@/shared/components/catalog";

export const GROUP_LABELS: Record<CatalogGroup, string> = {
  actions: "Ações",
  forms: "Formulários",
  feedback: "Feedback",
  navigation: "Navegação",
  layout: "Layout",
  data: "Dados",
  overlays: "Sobreposições",
  media: "Mídia",
  chat: "Conversas",
  motion: "Movimento",
};

export const FOUNDATIONS = [
  { id: "colors", name: "Cores" },
  { id: "typography", name: "Tipografia" },
  { id: "icons", name: "Ícones" },
  { id: "spacing", name: "Espaçamento e raios" },
  { id: "shadows", name: "Sombras" },
  { id: "brand", name: "Marca" },
  { id: "theme", name: "Tema claro e escuro" },
] as const;

export type FoundationId = (typeof FOUNDATIONS)[number]["id"];

export const FOUNDATION_GROUP = "foundations";
export const FOUNDATION_GROUP_LABEL = "Fundamentos";
