import {
  createContext,
  createElement,
  useContext,
  type ComponentType,
  type ReactElement,
  type ReactNode,
} from "react";

export const CATALOG_GROUPS = [
  "actions",
  "forms",
  "feedback",
  "navigation",
  "layout",
  "data",
  "overlays",
  "media",
  "chat",
  "motion",
] as const;

export type CatalogGroup = (typeof CATALOG_GROUPS)[number];

export type CatalogPreview = "inline" | "block";

export interface CatalogSample {
  id?: string;
  name: string;
  description?: string;
  render: () => ReactNode;
}

export interface CatalogEntry {
  id: string;
  name: string;
  group: CatalogGroup;
  components: readonly string[];
  description: string;
  status?: "documented" | "draft";
  preview?: CatalogPreview;
  example: CatalogSample;
  variants: readonly CatalogSample[];
  states?: readonly CatalogSample[];
  rules: {
    do: readonly string[];
    dont?: readonly string[];
  };
}

export function defineCatalogEntry(entry: CatalogEntry): CatalogEntry {
  return entry;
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
