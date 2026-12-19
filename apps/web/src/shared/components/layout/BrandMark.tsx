import { useTranslation } from "react-i18next";

export function BrandMark() {
  const { t } = useTranslation("common");

  return (
    <img
      src="/pingo-icon.svg"
      width={36}
      height={36}
      alt={t("platform.name")}
    />
  );
}
