import { TeamPanel } from "@/modules/team/presentation/TeamPanel";
import { useCallback, useMemo } from "react";
import { Box, Flex, Heading, Text } from "@chakra-ui/react";
import { useSearchParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { FiSettings, FiSparkles, FiUser } from "@/shared/components/icons";
import { PageHeader } from "@/shared/components/ui/PageHeader";
import {
  PAGE_GUTTER_TOP,
  PAGE_GUTTER_TOP_BLEED,
  PAGE_GUTTER_X_BLEED,
} from "@/shared/constants/layout";
import { useAuth } from "@/modules/auth";
import { ApprovalsPanel } from "@/modules/settings/presentation/components/ApprovalsPanel";
import { PreferencesPanel } from "@/modules/settings/presentation/components/PreferencesPanel";
import { ProfilePanel } from "@/modules/settings/presentation/components/ProfilePanel";
import {
  SettingsNav,
  type SettingsNavItem,
} from "@/modules/settings/presentation/components/SettingsNav";

const SECTIONS = ["profile", "preferences", "approvals", "team"] as const;
type SettingsSectionKey = (typeof SECTIONS)[number];

const isSection = (value: string | null): value is SettingsSectionKey =>
  SECTIONS.includes(value as SettingsSectionKey);

const ICONS = {
  profile: FiUser,
  team: FiUser,
  preferences: FiSettings,
  approvals: FiSparkles,
} as const;

/**
 * Configurações: Perfil, Preferências and Aprovações, picked on the side.
 * The section is in the URL (`?tab=`), so a link can open one of them; an
 * old link to Segurança opens Perfil, where the password now is.
 */
export function SettingsPage() {
  const { t } = useTranslation("settings");
  const { user } = useAuth();
  const [params, setParams] = useSearchParams();
  const requested = params.get("tab");
  const canManage = user?.active?.role === "ADMIN";
  const approvals =
    canManage && !!user?.active?.features.includes("AI_ACTIONS");
  const section: SettingsSectionKey =
    isSection(requested) &&
    (requested !== "team" || canManage) &&
    (requested !== "approvals" || approvals)
      ? requested
      : "profile";

  const items = useMemo<SettingsNavItem<SettingsSectionKey>[]>(
    () =>
      SECTIONS.filter(
        (value) =>
          (value !== "team" || canManage) &&
          (value !== "approvals" || approvals),
      ).map((value) => ({
        value,
        icon: ICONS[value],
        label: t(`page.nav.${value}.label`),
        hint: t(`page.nav.${value}.hint`),
      })),
    [t, canManage, approvals],
  );

  const handleSection = useCallback(
    (value: SettingsSectionKey) =>
      setParams(
        (current) => {
          const next = new URLSearchParams(current);
          if (value === "profile") next.delete("tab");
          else next.set("tab", value);
          return next;
        },
        { replace: true },
      ),
    [setParams],
  );

  // The shell renders a page only with a session.
  if (!user) return null;

  return (
    <>
      <PageHeader
        icon={FiSettings}
        title={t("page.title")}
        description={t("page.description", { name: user.name })}
      />
      <Flex
        direction={{ base: "column", lg: "row" }}
        flexGrow={1}
        mx={PAGE_GUTTER_X_BLEED}
        mt={PAGE_GUTTER_TOP_BLEED}
        mb={-6}
        minH={0}
      >
        <Box
          flexShrink={0}
          w={{ base: "full", lg: "280px" }}
          px="3"
          py={{ base: 3, lg: 6 }}
          bg="bg.shell"
          borderRightWidth={{ lg: "1px" }}
          borderBottomWidth={{ base: "1px", lg: 0 }}
          borderColor="border.subtle"
        >
          {/* Stays in place under the page header while the section
              scrolls. */}
          <Box
            position={{ lg: "sticky" }}
            top={{ lg: "calc(var(--page-header-h, 0px) + 24px)" }}
          >
            <SettingsNav
              items={items}
              value={section}
              onChange={handleSection}
            />
          </Box>
        </Box>
        <Box
          as="section"
          aria-labelledby="settings-section-title"
          flex="1"
          minW={0}
          px={{ base: 4, md: 8, xl: 12 }}
          pt={{ base: PAGE_GUTTER_TOP.base, md: 8 }}
          pb="12"
        >
          <Box maxW="1160px">
            <Box mb="6">
              <Heading
                as="h2"
                id="settings-section-title"
                fontSize="xl"
                fontWeight="semibold"
                letterSpacing="-0.01em"
                color="text.primary"
              >
                {t(`page.nav.${section}.label`)}
              </Heading>
              <Text fontSize="sm" color="text.muted" mt="1">
                {t(`page.nav.${section}.description`)}
              </Text>
            </Box>
            {section === "team" && user.active ? (
              <TeamPanel key={user.active.id} account={user.active} />
            ) : section === "profile" ? (
              <ProfilePanel user={user} />
            ) : section === "preferences" ? (
              <PreferencesPanel />
            ) : (
              <ApprovalsPanel />
            )}
          </Box>
        </Box>
      </Flex>
    </>
  );
}
