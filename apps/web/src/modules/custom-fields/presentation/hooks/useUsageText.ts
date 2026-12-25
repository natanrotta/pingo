import { useTranslation } from "react-i18next";

/** "2 contatos e 1 negócio", without the kind that has none. */
export function useUsageText() {
  const { t } = useTranslation("customFields");
  return ({
    contactCount,
    dealCount,
  }: {
    contactCount: number;
    dealCount: number;
  }): string => {
    const contacts = t("usage.contacts", { count: contactCount });
    const deals = t("usage.deals", { count: dealCount });
    if (dealCount === 0) return contacts;
    if (contactCount === 0) return deals;
    return t("usage.both", { contacts, deals });
  };
}
