import { lazyWithRetry } from "@/app/router/lazyWithRetry";
import { TeamPanel } from "@/modules/team/presentation/TeamPanel";
import { useCallback, useMemo } from "react";
import { Box, Flex, Heading, Text } from "@chakra-ui/react";
import { ROUTE_PATHS } from "@/app/router/RoutePaths";
import { requestLeave } from "@/shared/hooks/useUnsavedChangesGuard";
import { useNavigate, useParams, useSearchParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import {
  FiCode,
  FiListOrdered,
  FiSettings,
  FiSparkles,
  FiUser,
  FiWebhook,
} from "@/shared/components/icons";
import { PageHeader } from "@/shared/components/ui/PageHeader";
import {
  PAGE_GUTTER_TOP,
  PAGE_GUTTER_TOP_BLEED,
  PAGE_GUTTER_X,
  PAGE_GUTTER_X_BLEED,
} from "@/shared/constants/layout";
import { useAuth } from "@/modules/auth";
import { CustomFieldTemplatePage } from "@/modules/custom-fields/presentation/pages/CustomFieldTemplatePage";
import { TemplatesPanel, useCanManageTemplates } from "@/modules/custom-fields";
import { ApprovalsPanel } from "@/modules/settings/presentation/components/ApprovalsPanel";
import { PreferencesPanel } from "@/modules/settings/presentation/components/PreferencesPanel";
import { ProfilePanel } from "@/modules/settings/presentation/components/ProfilePanel";
import {
  SettingsNav,
  type SettingsNavItem,
} from "@/modules/settings/presentation/components/SettingsNav";

const ApiPanel = lazyWithRetry(() =>
  import("@/modules/account/presentation/pages/ApiPage").then((m) => ({
    default: m.ApiPage,
  })),
);

const WebhooksPanel = lazyWithRetry(() =>
  import("@/modules/webhooks").then((m) => ({
    default: m.AccountWebhooksPanel,
  })),
);

const SECTIONS = [
  "profile",
  "preferences",
  "custom-fields",
  "approvals",
  "team",
  "api",
  "webhooks",
] as const;
type SettingsSectionKey = (typeof SECTIONS)[number];

const ICONS = {
  api: FiCode,
  profile: FiUser,
  team: FiUser,
  preferences: FiSettings,
  "custom-fields": FiListOrdered,
  approvals: FiSparkles,
  webhooks: FiWebhook,
} as const;

/**
 * The section is in the URL (`?tab=`), so a link can open one of them; an
 * old link to Segurança opens Perfil, where the password now is.
 */
export function SettingsPage() {
  // The editor ships with Settings so changing panels never suspends the shell.
  const { templateId } = useParams();
  const navigate = useNavigate();
  const { t } = useTranslation("settings");
  const { user } = useAuth();
  const [params, setParams] = useSearchParams();
  const requested = templateId ? "custom-fields" : params.get("tab");
  const canManage = user?.active?.role === "ADMIN";
  const approvals =
    canManage && !!user?.active?.features.includes("AI_ACTIONS");
  const api = user?.active?.features.includes("PUBLIC_API");
  const webhooks =
    canManage && !!user?.active?.features.includes("DEVICE_WEBHOOKS");
  const customFields = useCanManageTemplates();

  const items = useMemo<SettingsNavItem<SettingsSectionKey>[]>(
    () =>
      SECTIONS.filter(
        (value) =>
          (value !== "team" || canManage) &&
          (value !== "approvals" || approvals) &&
          (value !== "custom-fields" || customFields) &&
          (value !== "api" || api) &&
          (value !== "webhooks" || webhooks),
      ).map((value) => ({
        value,
        icon: ICONS[value],
        label: t(`page.nav.${value}.label`),
        hint: t(`page.nav.${value}.hint`),
      })),
    [t, canManage, approvals, customFields, api, webhooks],
  );
  const section =
    items.find(({ value }) => value === requested)?.value ?? "profile";

  const handleSection = useCallback(
    (value: SettingsSectionKey) => {
      if (templateId) {
        requestLeave(() =>
          navigate(
            {
              pathname: ROUTE_PATHS.settings,
              search: value === "profile" ? "" : "?tab=" + value,
            },
            { replace: true },
          ),
        );
        return;
      }
      setParams(
        (current) => {
          const next = new URLSearchParams(current);
          if (value === "profile") next.delete("tab");
          else next.set("tab", value);
          return next;
        },
        { replace: true },
      );
    },
    [navigate, setParams, templateId],
  );

  // The shell renders a page only with a session.
  if (!user) return null;
  const heading = (
    <Box flex="1 1 220px" minW="0">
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
  );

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
        mb={PAGE_GUTTER_TOP_BLEED}
        minH={0}
      >
        <Box
          flexShrink={0}
          w={{ base: "full", lg: "240px" }}
          px="2"
          py={PAGE_GUTTER_TOP}
          bg="bg.shell"
          borderRightWidth={{ lg: "1px" }}
          borderBottomWidth={{ base: "1px", lg: 0 }}
          borderColor="border.subtle"
        >
          {/* Stays in place under the page header while the section
              scrolls. */}
          <Box
            position={{ lg: "sticky" }}
            top={{ lg: "calc(var(--page-header-h, 0px) + 16px)" }}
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
          px={PAGE_GUTTER_X}
          py={PAGE_GUTTER_TOP}
        >
          {!templateId && section !== "team" && section !== "api" && (
            <Box mb="4">{heading}</Box>
          )}
          {templateId ? (
            <CustomFieldTemplatePage />
          ) : section === "api" ? (
            <ApiPanel heading={heading} key={user.active?.id} />
          ) : section === "webhooks" ? (
            <WebhooksPanel key={user.active?.id} />
          ) : section === "team" && user.active ? (
            <TeamPanel
              heading={heading}
              key={user.active.id}
              account={user.active}
            />
          ) : section === "profile" ? (
            <ProfilePanel user={user} />
          ) : section === "preferences" ? (
            <PreferencesPanel />
          ) : section === "custom-fields" ? (
            <TemplatesPanel />
          ) : (
            <ApprovalsPanel />
          )}
        </Box>
      </Flex>
    </>
  );
}
