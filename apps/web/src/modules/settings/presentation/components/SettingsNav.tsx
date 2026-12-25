import { memo, useLayoutEffect, useRef } from "react";
import { chakra, Flex, Icon, Text } from "@chakra-ui/react";
import { useTranslation } from "react-i18next";
import type { IconType } from "@/shared/components/icons";

export interface SettingsNavItem<T extends string> {
  value: T;
  icon: IconType;
  label: string;
  /** What is in it, in a few words ("Nome, avatar e senha"). */
  hint: string;
}

interface SettingsNavProps<T extends string> {
  items: SettingsNavItem<T>[];
  value: T;
  onChange: (value: T) => void;
}

/**
 * The sections of Configurações, down the side (a row on a phone): a tile,
 * the name and what is in it. The current one is filled in blue.
 */
function SettingsNavComponent<T extends string>({
  items,
  value,
  onChange,
}: SettingsNavProps<T>) {
  const { t } = useTranslation("settings");
  const active = useRef<HTMLButtonElement>(null);
  useLayoutEffect(() => {
    const button = active.current;
    const list = button?.closest("ul");
    if (!button || !list || list.scrollWidth <= list.clientWidth) return;
    const item = button.getBoundingClientRect();
    const view = list.getBoundingClientRect();
    if (item.left < view.left || item.right > view.right)
      list.scrollLeft += item.left - view.left - (view.width - item.width) / 2;
  }, [value]);

  return (
    <chakra.nav aria-label={t("page.nav.label")} data-cy="settings-nav">
      <Text
        display={{ base: "none", lg: "block" }}
        fontSize="xs"
        color="text.muted"
        px="3"
        mb="2"
      >
        {t("page.nav.group")}
      </Text>
      <Flex
        as="ul"
        listStyleType="none"
        direction={{ base: "row", lg: "column" }}
        gap="1"
        overflowX={{ base: "auto", lg: "visible" }}
      >
        {items.map((item) => {
          const isCurrent = item.value === value;
          return (
            <li key={item.value}>
              <chakra.button
                ref={isCurrent ? active : undefined}
                type="button"
                aria-current={isCurrent ? "page" : undefined}
                onClick={() => onChange(item.value)}
                data-cy={`settings-nav-${item.value}`}
                display="flex"
                alignItems="center"
                gap="3"
                w={{ base: "auto", lg: "full" }}
                px="3"
                py="2.5"
                borderRadius="lg"
                textAlign="start"
                bg={isCurrent ? "bg.brand.subtle" : "transparent"}
                transition="background-color 150ms ease"
                _hover={{ bg: isCurrent ? "bg.brand.subtle" : "bg.hover" }}
                _focusVisible={{
                  outline: "2px solid",
                  outlineColor: "border.focus",
                  outlineOffset: "-2px",
                }}
              >
                <Flex
                  as="span"
                  boxSize="8"
                  flexShrink={0}
                  align="center"
                  justify="center"
                  borderRadius="md"
                  borderWidth={isCurrent ? 0 : "1px"}
                  borderColor="border.subtle"
                  bg={isCurrent ? "bg.brand.solid" : "bg.surface"}
                  color={isCurrent ? "text.onBrand" : "text.secondary"}
                  boxShadow={isCurrent ? "xs" : undefined}
                  transition="background-color 150ms ease, color 150ms ease"
                  aria-hidden
                >
                  <Icon boxSize="4">
                    <item.icon />
                  </Icon>
                </Flex>
                <Flex direction="column" minW={0} lineHeight="1.3">
                  <Text
                    as="span"
                    fontSize="sm"
                    fontWeight="medium"
                    color="text.primary"
                    whiteSpace="nowrap"
                  >
                    {item.label}
                  </Text>
                  <Text
                    as="span"
                    display={{ base: "none", lg: "block" }}
                    fontSize="xs"
                    color="text.muted"
                    truncate
                  >
                    {item.hint}
                  </Text>
                </Flex>
              </chakra.button>
            </li>
          );
        })}
      </Flex>
    </chakra.nav>
  );
}

export const SettingsNav = memo(
  SettingsNavComponent,
) as typeof SettingsNavComponent;
