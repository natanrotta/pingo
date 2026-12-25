import { useState } from "react";
import { Button } from "@chakra-ui/react";
import { useTranslation } from "react-i18next";
import { Navigate, useNavigate, useParams } from "react-router-dom";
import { ROUTE_PATHS } from "@/app/router/RoutePaths";
import { useCustomFieldTemplate } from "@/modules/custom-fields/application/query/useCustomFieldTemplates";
import type { CustomFieldTemplateDetail } from "@/modules/custom-fields/domain/entities/CustomField";
import { TemplateEditor } from "@/modules/custom-fields/presentation/components/TemplateEditor";
import { useCanManageTemplates } from "@/modules/custom-fields/presentation/hooks/useCanManageTemplates";
import {
  NEW_TEMPLATE,
  TEMPLATES_PATH,
} from "@/modules/custom-fields/presentation/utils/templatePath";
import { DetailPageSkeleton } from "@/shared/components/skeletons/DetailPageSkeleton";
import { Notice } from "@/shared/components/ui/Notice";
import { PageHeader } from "@/shared/components/ui/PageHeader";

/** Configurações › Campos personalizados › a template, new or saved. */
export function CustomFieldTemplatePage() {
  const { templateId = NEW_TEMPLATE } = useParams();
  const navigate = useNavigate();
  const backToList = () => navigate(TEMPLATES_PATH, { replace: true });
  if (!useCanManageTemplates())
    return <Navigate to={ROUTE_PATHS.settings} replace />;
  return templateId === NEW_TEMPLATE ? (
    <TemplateEditor template={null} onSaved={backToList} />
  ) : (
    <SavedTemplate key={templateId} id={templateId} onSaved={backToList} />
  );
}

function SavedTemplate({ id, onSaved }: { id: string; onSaved: () => void }) {
  const { t } = useTranslation("customFields");
  const query = useCustomFieldTemplate(id);
  // Read once: what comes later does not undo what is being typed.
  const [read, setRead] = useState<CustomFieldTemplateDetail | null>(null);
  if (!read && query.data && !query.isFetching) setRead(query.data);

  if (read) return <TemplateEditor template={read} onSaved={onSaved} />;
  if (!query.isError) return <DetailPageSkeleton variant="two-column" />;
  return (
    <>
      <PageHeader
        parent={{ label: t("title"), to: TEMPLATES_PATH }}
        title={t("panel.title")}
      />
      <Notice
        tone="error"
        title={t("loadError.title")}
        action={
          <Button
            size="sm"
            variant="outline"
            onClick={() => void query.refetch()}
          >
            {t("loadError.retry")}
          </Button>
        }
      >
        {t("loadError.description")}
      </Notice>
    </>
  );
}
