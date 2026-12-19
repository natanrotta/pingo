import { Box } from "@chakra-ui/react";
import { keyframes } from "@emotion/react";
import { useTranslation } from "react-i18next";

const float = keyframes`
  50% { transform: translateY(-7%); }
`;
const echo = keyframes`
  0%, 40% { transform: scale(.72); opacity: 0; }
  54% { opacity: .6; }
  92%, 100% { transform: scale(1.55); opacity: 0; }
`;

export function BrandMark({ decorative = false }: { decorative?: boolean }) {
  const { t } = useTranslation("common");

  return (
    <Box
      position="relative"
      boxSize="36px"
      flexShrink={0}
      _before={{
        content: '""',
        position: "absolute",
        inset: "8%",
        borderRadius: "full",
        border: "1px solid",
        borderColor: "bg.brand.solid",
        opacity: 0,
        _motionSafe: { animation: `${echo} 3.5s ease-out infinite` },
      }}
      css={{
        "& img": {
          position: "relative",
          _motionSafe: { animation: `${float} 3.5s ease-in-out infinite` },
        },
      }}
    >
      <img
        src="/pingo-icon.svg"
        width={36}
        height={36}
        alt={decorative ? "" : t("platform.name")}
      />
    </Box>
  );
}
