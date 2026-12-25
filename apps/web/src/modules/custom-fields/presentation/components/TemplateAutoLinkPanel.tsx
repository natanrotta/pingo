import { Box, Flex, Icon, Stack, Text, Button } from "@chakra-ui/react";
import { useTranslation } from "react-i18next";
import { generatePath, Link } from "react-router-dom";
import { MAX_CUSTOM_TEMPLATES_PER_RECORD } from "@pingo/shared-types";
import { ROUTE_PATHS } from "@/app/router/RoutePaths";
import { useAuth } from "@/modules/auth";
import { useCustomFieldTemplates } from "@/modules/custom-fields/application/query/useCustomFieldTemplates";
import { SwitchRow } from "@/shared/components/forms/SwitchRow";
import type { TemplateEditorState } from "../hooks/useTemplateEditor";
import {
  FiLink,
  FiBriefcase,
  FiUsers,
  FiArrowRight,
} from "@/shared/components/icons";
import { Panel } from "@/shared/components/ui/Panel";
import { ToneTile } from "@/shared/components/ui/ToneTile";

const TOGGLES = [
  {
    key: "appliesToContacts",
    label: "contacts",
    icon: FiUsers,
    feature: "CONTACTS",
    path: ROUTE_PATHS.contacts,
  },
  {
    key: "appliesToDeals",
    label: "deals",
    icon: FiBriefcase,
    feature: "PIPELINE",
    path: generatePath(ROUTE_PATHS.pipeline),
  },
] as const;

export function TemplateAutoLinkPanel({
  editor,
}: {
  editor: TemplateEditorState;
}) {
  const { t } = useTranslation("customFields");
  const { draft, saved, change } = editor;
  const features = useAuth().user?.active?.features;
  const { data: templates = [] } = useCustomFieldTemplates();

  return (
    <Stack gap="4" direction={{ base: "column", md: "row", xl: "column" }}>
      <Panel
        flex={{ md: "1", xl: "initial" }}
        title={t("editor.autoApply")}
        icon={
          <Icon color="text.brand">
            <FiLink />
          </Icon>
        }
      >
        {TOGGLES.map(({ key, label, icon }, index) => {
          const full =
            !draft[key] &&
            templates.filter((other) => other.id !== saved?.id && other[key])
              .length >= MAX_CUSTOM_TEMPLATES_PER_RECORD;
          return (
            <Box
              key={key}
              borderTopWidth={index ? "1px" : 0}
              borderColor="border.subtle"
            >
              <SwitchRow
                icon={
                  <ToneTile
                    icon={icon}
                    tone={draft[key] ? "info" : "neutral"}
                  />
                }
                label={t(`editor.${label}`)}
                hint={
                  full
                    ? t("editor.autoApplyFull", {
                        count: MAX_CUSTOM_TEMPLATES_PER_RECORD,
                      })
                    : undefined
                }
                checked={draft[key]}
                onChange={(checked) => change({ [key]: checked })}
                isDisabled={full}
              />
            </Box>
          );
        })}
        <Text px="4" pb="4" pt="1" color="text.muted" fontSize="xs">
          {t("editor.autoApplyHint")}
        </Text>
      </Panel>
      <Panel flex={{ md: "1", xl: "initial" }} title={t("panel.manual")}>
        <Stack p="4" gap="3">
          <Text color="text.secondary" fontSize="sm">
            {t("editor.manualHint")}
          </Text>
          {saved ? (
            <Flex gap="2" wrap="wrap">
              {TOGGLES.map(({ feature, path, label }) =>
                features?.includes(feature) ? (
                  <Button key={feature} asChild size="sm" variant="outline">
                    <Link to={path}>
                      {t(`editor.open.${label}`)} <FiArrowRight aria-hidden />
                    </Link>
                  </Button>
                ) : null,
              )}
            </Flex>
          ) : null}
        </Stack>
      </Panel>
    </Stack>
  );
}
