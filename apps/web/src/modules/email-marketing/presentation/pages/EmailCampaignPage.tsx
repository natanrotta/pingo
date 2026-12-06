import { generatePath, useNavigate, useParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { FiSend } from "@/shared/components/icons";
import { DetailPageGuard } from "@/shared/components/ui/DetailPageGuard";
import { PageHeader } from "@/shared/components/ui/PageHeader";
import { ROUTE_PATHS } from "@/app/router/RoutePaths";
import { useAuth } from "@/modules/auth";
import { EmailCampaignDetail } from "@/modules/email-marketing/presentation/components/EmailCampaignDetail";
import { EmailCampaignWizard } from "@/modules/email-marketing/presentation/components/EmailCampaignWizard";
import { useEmailCampaign } from "@/modules/email-marketing/presentation/hooks/useEmailCampaigns";

const NEW = "new";
const PARENT = `${ROUTE_PATHS.emailMarketing}`;

/** A campaign's page; `/email-marketing/campaigns/new` is the wizard. */
export function EmailCampaignPage() {
  const { t } = useTranslation("emailMarketing");
  const { user } = useAuth();
  const navigate = useNavigate();
  const { id = NEW } = useParams<{ id: string }>();
  const isNew = id === NEW;
  const { data: campaign, isPending, error } = useEmailCampaign(
    isNew ? undefined : id,
  );

  if (!user) return null;

  if (isNew) {
    return (
      <>
        <PageHeader
          icon={FiSend}
          title={t("wizard.title")}
          parent={{ label: t("page.title"), to: PARENT }}
        />
        <EmailCampaignWizard
          recipient={{ name: user.name, email: user.email }}
          onCreated={(created) =>
            navigate(generatePath(ROUTE_PATHS.emailCampaign, { id: created.id }), {
              replace: true,
            })
          }
        />
      </>
    );
  }
  return (
    <>
      <PageHeader
        icon={FiSend}
        title={campaign?.name ?? t("detail.title")}
        parent={{ label: t("page.title"), to: PARENT }}
      />
      <DetailPageGuard
        isLoading={isPending}
        error={error}
        entity={campaign}
        skeletonVariant="single"
        notFoundMessage={t("detail.notFound")}
      >
        {campaign ? <EmailCampaignDetail campaign={campaign} /> : null}
      </DetailPageGuard>
    </>
  );
}
