import { memo, type ReactNode } from "react";
import { Box, Flex, Icon, Text } from "@chakra-ui/react";
import { TagChip, type TagWithCount } from "@/modules/contacts";
import { FiWebhook, type IconType } from "@/shared/components/icons";

/** A small tinted square with a glyph: a field, a step of the flow. */
export const GlyphTile = memo(function GlyphTile({
  icon: TileIcon,
  isMuted = false,
}: {
  icon: IconType;
  isMuted?: boolean;
}) {
  return (
    <Flex
      aria-hidden
      align="center"
      justify="center"
      boxSize="6"
      flexShrink={0}
      borderRadius="md"
      bg={isMuted ? "bg.muted" : "status.info.bg"}
      color={isMuted ? "text.muted" : "status.info.fg"}
    >
      <Icon boxSize="3.5">
        <TileIcon />
      </Icon>
    </Flex>
  );
});

/** The webhook's own tile: brand blue while it is on, gray while paused. */
export const WebhookTile = memo(function WebhookTile({
  isActive,
}: {
  isActive: boolean;
}) {
  return (
    <Flex
      aria-hidden
      align="center"
      justify="center"
      boxSize="9"
      flexShrink={0}
      borderRadius="10px"
      bg={isActive ? "bg.brand.solid" : "bg.muted"}
      color={isActive ? "text.onBrand" : "text.muted"}
      borderWidth={isActive ? undefined : "1px"}
      borderColor="border.subtle"
      boxShadow={isActive ? "shadow.tile" : undefined}
    >
      <Icon boxSize="4">
        <FiWebhook />
      </Icon>
    </Flex>
  );
});

/** The chips of the tags picked, in order; an id with no tag is left out. */
export function WebhookTagChips({
  tagIds,
  tags,
  max,
  empty,
}: {
  tagIds: readonly string[];
  tags: ReadonlyMap<string, TagWithCount>;
  /** At most this many, then "+N". */
  max?: number;
  /** What shows with no tag. */
  empty?: ReactNode;
}) {
  const known = tagIds
    .map((id) => tags.get(id))
    .filter((tag): tag is TagWithCount => tag !== undefined);
  if (known.length === 0) return empty ? <>{empty}</> : null;
  const shown = max === undefined ? known : known.slice(0, max);
  const rest = known.length - shown.length;
  return (
    <Flex align="center" gap="1" wrap="wrap" minW={0}>
      {shown.map((tag) => (
        <TagChip key={tag.id} label={tag.label} color={tag.color} />
      ))}
      {rest > 0 ? (
        <Text as="span" fontSize="xs" color="text.muted">
          +{rest}
        </Text>
      ) : null}
    </Flex>
  );
}

/** A colored dot, the size of a tag's. */
export function Dot({ color }: { color: string }) {
  return (
    <Box
      as="span"
      aria-hidden
      display="inline-block"
      boxSize="2"
      borderRadius="full"
      bg={color}
      flexShrink={0}
    />
  );
}
