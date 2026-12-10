import { memo } from "react";
import { chakra } from "@chakra-ui/react";
import ptBR from "@/assets/flags/pt-BR.svg";
import en from "@/assets/flags/en.svg";
import es from "@/assets/flags/es.svg";

// A flag's colors are the flag's and never follow the theme, so they live in
// the SVG files and not in the sources.
const FLAGS: Record<string, string> = { "pt-BR": ptBR, en, es };

interface LanguageFlagProps {
  /** `pt-BR`, `en` or `es`. */
  language: string;
}

/**
 * The flag of a language of the interface, small, beside its name. Drawn,
 * not an emoji: Windows shows flag emojis as two letters.
 */
export const LanguageFlag = memo(function LanguageFlag({
  language,
}: LanguageFlagProps) {
  const src = FLAGS[language];
  if (!src) return null;
  return (
    <chakra.img
      src={src}
      alt=""
      aria-hidden
      w="18px"
      h="13px"
      flexShrink={0}
      objectFit="cover"
      borderRadius="3px"
      boxShadow="0 0 0 1px {colors.border.subtle}"
      data-cy={`language-flag-${language}`}
    />
  );
});
