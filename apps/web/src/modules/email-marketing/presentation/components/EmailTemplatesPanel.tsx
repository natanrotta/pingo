import { SimpleGrid } from "@chakra-ui/react";
import { useNavigate, generatePath } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { FiMail } from "@/shared/components/icons";
import { EntityCardSkeleton } from "@/shared/components/skeletons/EntityCardSkeleton";
import { EmptyState } from "@/shared/components/ui/EmptyState";
import { ROUTE_PATHS } from "@/app/router/RoutePaths";
import {
  EmailTemplateCard,
  NewEmailTemplateCard,
} from "@/modules/email-marketing/presentation/components/EmailTemplateCard";
import { useEmailTemplates } from "@/modules/email-marketing/presentation/hooks/useEmailTemplates";

const COLUMNS = { base: 1, sm: 2, lg: 3, "2xl": 4 };

/** Templates: the account's e-mail templates, the last edited first. */
export function EmailTemplatesPanel() {
  const { t } = useTranslation("emailMarketing");
  const navigate = useNavigate();
  const { data: templates, isPending, isError } = useEmailTemplates();

  if (isPending) {
    return (
      <SimpleGrid columns={COLUMNS} gap="4">
        {Array.from({ length: 3 }).map((_, index) => (
          <EntityCardSkeleton key={index} />
        ))}
      </SimpleGrid>
    );
  }

  if (isError || templates.length === 0) {
    return (
      <EmptyState
        icon={FiMail}
        title={isError ? t("templates.loadError") : t("templates.emptyTitle")}
        description={
          isError ? t("templates.loadErrorDescription") : t("templates.emptyDescription")
        }
        actionLabel={t("templates.new")}
        onAction={() =>
          navigate(generatePath(ROUTE_PATHS.emailTemplateEditor, { id: "new" }))
        }
      />
    );
  }

  return (
    <SimpleGrid columns={COLUMNS} gap="4" data-cy="email-templates">
      <NewEmailTemplateCard />
      {templates.map((template) => (
        <EmailTemplateCard key={template.id} template={template} />
      ))}
    </SimpleGrid>
  );
}
