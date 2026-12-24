import { memo } from "react";
import { Box, Text, IconButton } from "@chakra-ui/react";
import { FiExternalLink } from "@/shared/components/icons";
import { useGuideText } from "../hooks/useGuideText";
import type {
  CatalogPreview,
  CatalogSample,
} from "@/shared/components/catalog";
import { PreviewSurface } from "./PreviewSurface";

interface SampleCardProps {
  sample: CatalogSample;
  mode: CatalogPreview;
  onChoose: (item: CatalogSample) => void;
}

export const SampleCard = memo(function SampleCard({
  sample,
  mode,
  onChoose,
}: SampleCardProps) {
  const t = useGuideText();
  return (
    <Box
      as="figure"
      borderWidth="1px"
      borderColor="border.subtle"
      borderRadius="xl"
      overflow="hidden"
      bg="bg.surface"
      display="flex"
      flexDirection="column"
    >
      <Box
        px={4}
        py={3}
        borderBottomWidth="1px"
        borderColor="border.subtle"
        bg="bg.muted"
      >
        <IconButton
          float="right"
          aria-label={t("open", { name: sample.name })}
          onClick={() => onChoose(sample)}
          size="xs"
          variant="ghost"
        >
          <FiExternalLink />
        </IconButton>
        <Text textStyle="label" color="text.primary">
          {sample.name}
        </Text>
        {sample.description && (
          <Text textStyle="caption" color="text.muted">
            {sample.description}
          </Text>
        )}
      </Box>
      <Box flex={1}>
        <PreviewSurface mode={mode}>{sample.render()}</PreviewSurface>
      </Box>
    </Box>
  );
});
