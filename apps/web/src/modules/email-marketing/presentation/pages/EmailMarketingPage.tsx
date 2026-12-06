import { useCallback, useMemo } from "react";
import { Box } from "@chakra-ui/react";
import { useSearchParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { FiFileText, FiLink, FiMail, FiSend } from "@/shared/components/icons";
import { PageHeader } from "@/shared/components/ui/PageHeader";
import { PageTabs, type PageTabItem } from "@/shared/components/ui/PageTabs";
import {
  PAGE_GUTTER_TOP,
  PAGE_GUTTER_TOP_BLEED,
  PAGE_GUTTER_X,
  PAGE_GUTTER_X_BLEED,
} from "@/shared/constants/layout";
import { EmailCampaignsPanel } from "@/modules/email-marketing/presentation/components/EmailCampaignsPanel";
import { EmailConnectionPanel } from "@/modules/email-marketing/presentation/components/EmailConnectionPanel";
import { EmailTemplatesPanel } from "@/modules/email-marketing/presentation/components/EmailTemplatesPanel";

const TABS = ["campaigns", "templates", "connection"] as const;
type EmailMarketingTab = (typeof TABS)[number];

const isTab = (value: string | null): value is EmailMarketingTab =>
  TABS.includes(value as EmailMarketingTab);

/** E-mail: the campaigns (first), the templates and the MillionSend
 *  connection. The tab is in the URL (`?tab=`), so a link can open one. */
export function EmailMarketingPage() {
  const { t } = useTranslation("emailMarketing");
  const [params, setParams] = useSearchParams();
  const requested = params.get("tab");
  const tab: EmailMarketingTab = isTab(requested) ? requested : "campaigns";

  const items = useMemo<PageTabItem[]>(
    () => [
      { value: "campaigns", label: t("page.tabs.campaigns"), icon: <FiSend /> },
      { value: "templates", label: t("page.tabs.templates"), icon: <FiFileText /> },
      { value: "connection", label: t("page.tabs.connection"), icon: <FiLink /> },
    ],
    [t],
  );

  const handleTab = useCallback(
    (value: string) =>
      setParams(
        (current) => {
          const next = new URLSearchParams(current);
          if (value === "campaigns") next.delete("tab");
          else next.set("tab", value);
          return next;
        },
        { replace: true },
      ),
    [setParams],
  );

  return (
    <>
      <PageHeader
        icon={FiMail}
        accent="pink"
        title={t("page.title")}
        description={t("page.description")}
      />
      <Box mx={PAGE_GUTTER_X_BLEED} mt={PAGE_GUTTER_TOP_BLEED} pb="10">
        <PageTabs
          items={items}
          value={tab}
          onChange={handleTab}
          ariaLabel={t("page.tabs.label")}
          px={PAGE_GUTTER_X}
        >
          <Box px={PAGE_GUTTER_X} pt={PAGE_GUTTER_TOP}>
            {tab === "campaigns" ? (
              <EmailCampaignsPanel />
            ) : tab === "templates" ? (
              <EmailTemplatesPanel />
            ) : (
              <EmailConnectionPanel />
            )}
          </Box>
        </PageTabs>
      </Box>
    </>
  );
}
