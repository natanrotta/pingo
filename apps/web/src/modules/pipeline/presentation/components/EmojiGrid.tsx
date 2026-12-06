import { memo } from "react";
import { chakra, Grid } from "@chakra-ui/react";
import { useTranslation } from "react-i18next";
import { PIPELINE_EMOJIS, type PipelineEmoji } from "@pingo/shared-types";

interface EmojiGridProps {
  value: string;
  onChange: (emoji: PipelineEmoji) => void;
}

/** The emojis a group can have, nine a row; the chosen one is pressed. */
export const EmojiGrid = memo(function EmojiGrid({ value, onChange }: EmojiGridProps) {
  const { t } = useTranslation("pipeline");
  return (
    <Grid
      role="group"
      aria-label={t("groupModal.emoji")}
      templateColumns="repeat(9, 1fr)"
      gap="1"
      data-cy="pipeline-emoji-grid"
    >
      {PIPELINE_EMOJIS.map((emoji) => {
        const isChosen = emoji === value;
        return (
          <chakra.button
            key={emoji}
            type="button"
            aria-label={emoji}
            aria-pressed={isChosen}
            onClick={() => onChange(emoji)}
            display="grid"
            placeItems="center"
            h="9"
            fontSize="lg"
            borderRadius="8px"
            borderWidth="2px"
            borderColor={isChosen ? "border.brand" : "transparent"}
            bg={isChosen ? "bg.muted" : undefined}
            _hover={{ bg: "bg.hover" }}
            _focusVisible={{
              outline: "2px solid",
              outlineColor: "border.focus",
              outlineOffset: "1px",
            }}
          >
            {emoji}
          </chakra.button>
        );
      })}
    </Grid>
  );
});
