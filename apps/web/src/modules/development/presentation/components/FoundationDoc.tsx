import { ShadowsDoc } from "./foundation/ShadowsDoc";
import type { ComponentType } from "react";
import { Box } from "@chakra-ui/react";
import {
  FOUNDATIONS,
  type FoundationId,
} from "../../domain/entities/StyleguideNav";
import { DocHeader } from "./DocHeader";
import { BrandDoc } from "./foundation/BrandDoc";
import { ColorsDoc } from "./foundation/ColorsDoc";
import { IconsDoc } from "./foundation/IconsDoc";
import { SpacingDoc } from "./foundation/SpacingDoc";
import { ThemeDoc } from "./foundation/ThemeDoc";
import { TypographyDoc } from "./foundation/TypographyDoc";

const PAGES: Record<
  FoundationId,
  { description: string; Page: ComponentType }
> = {
  colors: {
    description:
      "Tokens semânticos (claro e escuro) e as paletas que os alimentam.",
    Page: ColorsDoc,
  },
  typography: {
    description:
      "Geist para a interface e Geist Mono para código, identificadores e valores copiáveis.",
    Page: TypographyDoc,
  },
  icons: {
    description: "Ícones Lucide disponíveis no Pingo.",
    Page: IconsDoc,
  },
  shadows: {
    description: "Sombras do tema para controles, cartões e sobreposições.",
    Page: ShadowsDoc,
  },
  spacing: {
    description: "Escala de espaço e raios do tema.",
    Page: SpacingDoc,
  },
  brand: {
    description: "Símbolo do Pingo e marcas dos canais de atendimento.",
    Page: BrandDoc,
  },
  theme: {
    description: "Claro e escuro com os mesmos tokens.",
    Page: ThemeDoc,
  },
};

export function FoundationDoc({ id }: { id: FoundationId }) {
  const { description, Page } = PAGES[id];
  const name = FOUNDATIONS.find((item) => item.id === id)?.name ?? id;
  return (
    <Box>
      <DocHeader title={name} description={description} />
      <Page />
    </Box>
  );
}
