import { generatePath, useNavigate, useParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { ErrorCodes } from "@pingo/shared-types";
import { AppError } from "@/core/errors/AppError";
import { FiMail } from "@/shared/components/icons";
import { DetailPageGuard } from "@/shared/components/ui/DetailPageGuard";
import { PageHeader } from "@/shared/components/ui/PageHeader";
import { ROUTE_PATHS } from "@/app/router/RoutePaths";
import { useAuth } from "@/modules/auth";
import { EmailTemplateEditor } from "@/modules/email-marketing/presentation/components/EmailTemplateEditor";
import { useEmailTemplate } from "@/modules/email-marketing/presentation/hooks/useEmailTemplates";

const NEW = "new";
/** Back to the Templates tab (the page opens on Campanhas). */
const TEMPLATES_TAB = `${ROUTE_PATHS.emailMarketing}?tab=templates`;

/** A template's editor; `/email-marketing/templates/new` for a new one. */
export function EmailTemplateEditorPage() {
  const { t } = useTranslation("emailMarketing");
  const { user } = useAuth();
  const navigate = useNavigate();
  const { id = NEW } = useParams<{ id: string }>();
  const isNew = id === NEW;
  const { data: template, isPending, error } = useEmailTemplate(
    isNew ? undefined : id,
  );

  // The shell renders a page only with a session.
  if (!user) return null;

  const header = (
    <PageHeader
      icon={FiMail}
      title={isNew ? t("editor.newTitle") : (template?.name ?? t("editor.title"))}
      parent={{ label: t("page.title"), to: TEMPLATES_TAB }}
    />
  );
  const editor = (
    <EmailTemplateEditor
      template={template}
      recipient={{ name: user.name, email: user.email }}
      onCreated={(created) =>
        navigate(generatePath(ROUTE_PATHS.emailTemplateEditor, { id: created.id }), {
          replace: true,
        })
      }
      onDeleted={() => navigate(TEMPLATES_TAB, { replace: true })}
    />
  );

  if (isNew) {
    return (
      <>
        {header}
        {editor}
      </>
    );
  }
  return (
    <>
      {header}
      <DetailPageGuard
        isLoading={isPending}
        error={isMissing(error) ? undefined : error}
        entity={template}
        skeletonVariant="two-column"
        notFoundMessage={t("editor.notFound")}
      >
        {editor}
      </DetailPageGuard>
    </>
  );
}

const isMissing = (error: unknown) =>
  error instanceof AppError &&
  (error.code === ErrorCodes.EMAIL_TEMPLATE_NOT_FOUND || error.statusCode === 404);
