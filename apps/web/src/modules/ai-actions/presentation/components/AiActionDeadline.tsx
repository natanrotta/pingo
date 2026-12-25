import { chakra } from "@chakra-ui/react";
import { useTranslation } from "react-i18next";
import { formatDateTime } from "@/shared/utils/date";
import { timeLeft } from "@/modules/ai-actions/presentation/utils/aiActionDisplay";

interface AiActionDeadlineProps {
  at: string;
}

/** "Vence em 5 h": until when a request can be answered, with the exact
 *  moment on hover. */
export function AiActionDeadline({ at }: AiActionDeadlineProps) {
  const { t, i18n } = useTranslation("aiActions");
  const when = timeLeft(at, i18n.language);
  return (
    <chakra.time
      dateTime={at}
      title={formatDateTime(at)}
      fontSize="xs"
      color="text.muted"
      textStyle="numeric"
      whiteSpace="nowrap"
    >
      {when ? t("time.expiresIn", { when }) : t("time.expired")}
    </chakra.time>
  );
}
