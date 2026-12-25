import { memo } from "react";
import { chakra, Grid } from "@chakra-ui/react";
import { useTranslation } from "react-i18next";
import { TAG_COLORS, type TagColor } from "@pingo/shared-types";
import { TagDot } from "@/modules/contacts/presentation/components/TagDot";

interface TagColorPickerProps {
  value: string;
  onChange: (color: TagColor) => void;
}

/** The colors of a tag, one round swatch each; the chosen one is
 *  pressed and ringed. */
export const TagColorPicker = memo(function TagColorPicker({
  value,
  onChange,
}: TagColorPickerProps) {
  const { t } = useTranslation("contacts");
  return (
    <Grid
      role="group"
      aria-label={t("tags.color")}
      columnGap="1"
      rowGap="1.5"
      templateColumns="repeat(8, minmax(0, 2rem))"
      justifyContent="space-between"
      w="full"
      data-cy="tag-color-picker"
    >
      {TAG_COLORS.map((color) => {
        const isChosen = color === value;
        return (
          <chakra.button
            key={color}
            type="button"
            aria-label={t(`colors.${color}`)}
            aria-pressed={isChosen}
            onClick={() => onChange(color)}
            display="grid"
            placeItems="center"
            title={t(`colors.${color}`)}
            w="full"
            aspectRatio="1"
            borderRadius="full"
            borderWidth="2px"
            borderColor={isChosen ? "border.brand" : "transparent"}
            transition="border-color 150ms ease, background-color 150ms ease"
            _hover={{ bg: "bg.hover" }}
            _focusVisible={{
              outline: "2px solid",
              outlineColor: "border.focus",
              outlineOffset: "1px",
            }}
          >
            <TagDot color={color} size="lg" />
          </chakra.button>
        );
      })}
    </Grid>
  );
});
