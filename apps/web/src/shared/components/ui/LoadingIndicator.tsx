import { Spinner, type SpinnerProps } from "@chakra-ui/react";
import { useTranslation } from "react-i18next";

interface LoadingIndicatorProps {
  size?: SpinnerProps["size"];
  muted?: boolean;
  /** Hide the spinner when adjacent text already describes the operation. */
  decorative?: boolean;
}

export function LoadingIndicator({
  size,
  muted,
  decorative,
}: LoadingIndicatorProps) {
  const { t } = useTranslation("common");
  return (
    <Spinner
      size={size}
      color={muted ? "text.muted" : undefined}
      role={decorative ? undefined : "status"}
      aria-hidden={decorative}
      aria-label={decorative ? undefined : t("searchSelect.loading")}
    />
  );
}
