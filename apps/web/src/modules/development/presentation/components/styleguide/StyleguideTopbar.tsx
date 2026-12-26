import { Box, Flex, Icon, IconButton, Text } from "@chakra-ui/react";
import {
  FiArrowUpRight,
  FiChevronLeft,
  FiChevronRight,
  FiMenu,
} from "@/shared/components/icons";
import { Link } from "react-router-dom";
import { ROUTE_PATHS } from "@/app/router/RoutePaths";
import { ColorModeToggle } from "@/shared/components/ui/ColorModeToggle";
import { pages } from "../../hooks/useCatalog";
import { useGuideText } from "../../hooks/useGuideText";

export function StyleguideTopbar({
  index,
  group,
  onMenu,
}: {
  index: number;
  group: string;
  onMenu: () => void;
}) {
  const t = useGuideText();
  return (
    <Flex
      as="header"
      align="center"
      gap={{ base: 1, md: 3 }}
      h={16}
      flexShrink={0}
      px={{ base: 3, md: 6 }}
      borderBottomWidth="1px"
      borderColor="border.default"
    >
      <IconButton
        hideFrom="lg"
        aria-label={t("library")}
        variant="ghost"
        onClick={onMenu}
      >
        <FiMenu />
      </IconButton>
      <Flex
        align="center"
        gap={2}
        color="text.muted"
        minW={0}
        flex={1}
        fontSize="md"
      >
        <Text hideBelow="md">{group}</Text>
        <Icon hideBelow="md" as={FiChevronRight} boxSize={3.5} />
        <Text color="text.primary" fontWeight="medium" truncate>
          {pages[index].title}
        </Text>
      </Flex>
      <Flex>
        {[-1, 1].map((step) => {
          const page = pages[(index + step + pages.length) % pages.length];
          const label =
            t(step === 1 ? "next" : "previous") + " · " + page.title;
          return (
            <IconButton
              key={step}
              asChild
              size={{ base: "sm", md: "xs" }}
              variant="ghost"
              aria-label={label}
              title={label}
            >
              <Link to={page.to}>
                <Icon
                  as={step === 1 ? FiChevronRight : FiChevronLeft}
                  boxSize={4}
                />
              </Link>
            </IconButton>
          );
        })}
      </Flex>
      <Box
        hideBelow="md"
        h={5}
        borderLeftWidth="1px"
        borderColor="border.default"
      />
      <ColorModeToggle shape="labeled" />
      <IconButton
        asChild
        variant="ghost"
        title={t("back")}
        aria-label={t("back")}
        size="sm"
      >
        <Link to={ROUTE_PATHS.devices}>
          <FiArrowUpRight />
        </Link>
      </IconButton>
    </Flex>
  );
}
