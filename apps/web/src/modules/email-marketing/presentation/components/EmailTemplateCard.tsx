import { memo } from "react";
import { Box, chakra, Flex, Text } from "@chakra-ui/react";
import { generatePath, Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { FiPlus } from "@/shared/components/icons";
import { formatCreatedDate } from "@/shared/utils/date";
import { ROUTE_PATHS } from "@/app/router/RoutePaths";
import type { EmailTemplate } from "@/modules/email-marketing/domain/entities/EmailMarketing";

const THUMB_WIDTH = 600;
const THUMB_HEIGHT = 720;
const SCALE = 0.4;

const cardStyle = {
  display: "flex",
  flexDirection: "column",
  bg: "bg.surface",
  borderWidth: "1px",
  borderColor: "border.subtle",
  borderRadius: "xl",
  overflow: "hidden",
  boxShadow: "shadow.card",
  transition: "border-color 150ms ease, box-shadow 150ms ease",
  _hover: { borderColor: "border.brand" },
  _focusVisible: { outline: "2px solid", outlineColor: "border.brand" },
} as const;

/** A template in the gallery: a shrunk view of its HTML, its name, subject
 *  and when it was last edited. */
export const EmailTemplateCard = memo(function EmailTemplateCard({
  template,
}: {
  template: EmailTemplate;
}) {
  const { t } = useTranslation("emailMarketing");
  return (
    <Box
      asChild
      {...cardStyle}
      data-cy="email-template-card"
    >
      <Link to={generatePath(ROUTE_PATHS.emailTemplateEditor, { id: template.id })}>
        <Box
          h={`${THUMB_HEIGHT * SCALE}px`}
          overflow="hidden"
          bg="white"
          borderBottomWidth="1px"
          borderColor="border.subtle"
          position="relative"
          aria-hidden
        >
          <chakra.iframe
            title={template.name}
            sandbox=""
            srcDoc={template.html}
            tabIndex={-1}
            w={`${THUMB_WIDTH}px`}
            h={`${THUMB_HEIGHT}px`}
            border="0"
            transform={`scale(${SCALE})`}
            transformOrigin="top left"
            pointerEvents="none"
          />
        </Box>
        <Flex direction="column" gap="0.5" px="4" py="3" minW={0}>
          <Text fontWeight="600" color="text.primary" truncate>
            {template.name}
          </Text>
          <Text fontSize="sm" color="text.secondary" truncate>
            {template.subject}
          </Text>
          <Text fontSize="xs" color="text.muted" truncate>
            {t("templates.editedAt", { date: formatCreatedDate(template.updatedAt) })}
            {template.campaignCount > 0
              ? ` · ${t("templates.inCampaigns", { count: template.campaignCount })}`
              : ""}
          </Text>
        </Flex>
      </Link>
    </Box>
  );
});

/** The first card of the gallery: a new template. */
export function NewEmailTemplateCard() {
  const { t } = useTranslation("emailMarketing");
  return (
    <Box
      asChild
      {...cardStyle}
      borderStyle="dashed"
      boxShadow="none"
      bg="bg.sunken"
      alignItems="center"
      justifyContent="center"
      minH={`${THUMB_HEIGHT * SCALE + 76}px`}
      gap="2"
      color="text.secondary"
      data-cy="email-template-new"
    >
      <Link to={generatePath(ROUTE_PATHS.emailTemplateEditor, { id: "new" })}>
        <FiPlus />
        <Text fontWeight="600">{t("templates.new")}</Text>
      </Link>
    </Box>
  );
}
