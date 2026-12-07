import { memo } from "react";
import { Avatar } from "@/components/ui/avatar";
import { tagColorToken, tagTint } from "@/modules/contacts";
import { avatarColorOf } from "@/modules/pipeline/presentation/utils/dealCard";

const BOX = { sm: "8", md: "9", lg: "11" } as const;

/** A contact on the board: its initials in a rounded square, tinted by its
 *  name, with an edge of the same tint. */
export const ContactAvatar = memo(function ContactAvatar({
  name,
  size = "md",
}: {
  name: string;
  size?: keyof typeof BOX;
}) {
  const color = avatarColorOf(name);
  return (
    <Avatar
      aria-hidden="true"
      name={name}
      shape="rounded"
      boxSize={BOX[size]}
      flexShrink={0}
      borderRadius={size === "lg" ? "xl" : "lg"}
      borderWidth="1px"
      borderColor={`color-mix(in srgb, {colors.${tagColorToken(color)}} 28%, transparent)`}
      fontSize={size === "lg" ? "sm" : "xs"}
      fontWeight="600"
      bg={tagTint(color)}
      color={tagColorToken(color)}
    />
  );
});
