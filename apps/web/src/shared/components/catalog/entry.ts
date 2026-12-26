import {
  createContext,
  createElement,
  useContext,
  type ComponentType,
  type ReactElement,
  type ReactNode,
} from "react";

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

interface BaseEntry {
  id: string;
  title: string;
  group: keyof typeof groups;
  components: string[];
  description: string;
  rule: string;
  /** Preserve the gallery sequence used in visual regression tests. */
  order: number;
  Preview: ComponentType;
  avoid?: string;
}

export type CatalogEntry = BaseEntry &
  (
    | { group: "fundamentos"; example?: never; Doc?: ComponentType }
    | {
        group: Exclude<keyof typeof groups, "fundamentos">;
        example: CatalogSample;
        variants: readonly CatalogSample[];
        states?: readonly CatalogSample[];
        preview?: CatalogPreview;
      }
  );

export function sample(
  name: string,
  render: CatalogSample["render"],
  description?: string,
): CatalogSample {
  return { name, render, description };
}

export type CatalogPreview = "inline" | "block";

export interface CatalogSample {
  id?: string;
  name: string;
  description?: string;
  render: () => ReactNode;
}

export type CatalogScalar =
  | "text"
  | boolean
  | readonly string[]
  | { min: number; max: number; step?: number };
export type CatalogControl =
  CatalogScalar | { items: Record<string, CatalogScalar> };
type Controls<P> = {
  [K in keyof P]?: NonNullable<P[K]> extends readonly (infer Item)[]
    ? { items: Partial<Record<keyof Item, CatalogScalar>> }
    : CatalogScalar;
};

export interface CatalogEditorProps {
  element: ReactElement<object>;
  fields: Record<string, CatalogControl>;
  scenario: boolean;
  bind: Record<string, string>;
  outlet: HTMLElement | null;
}

export const CatalogBindings = createContext<Record<string, unknown>>({});

export const CatalogEditor = createContext<{
  Editor: ComponentType<CatalogEditorProps>;
  outlet: HTMLElement | null;
} | null>(null);

// Keep generic component signatures at the call site. Only Testar supplies an editor.
export function editable<C extends (props: never) => ReactNode>(
  target: C,
  fields: Controls<Parameters<C>[0]>,
  options?: {
    scenario?: boolean;
    bind?: Partial<Record<keyof Parameters<C>[0], keyof Parameters<C>[0]>>;
  },
): C;
export function editable(
  target: (props: never) => ReactNode,
  fields: Record<string, CatalogControl>,
  {
    scenario = false,
    bind = {},
  }: { scenario?: boolean; bind?: Record<string, string> } = {},
): unknown {
  return function CatalogTarget(props: object) {
    const editor = useContext(CatalogEditor);
    const element = createElement(target as ComponentType<object>, props);
    return editor
      ? createElement(editor.Editor, {
          element,
          fields,
          scenario,
          bind,
          outlet: editor.outlet,
        })
      : element;
  };
}
