import { memo } from "react";
import { chakra, type HTMLChakraProps } from "@chakra-ui/react";
import { useTranslation } from "react-i18next";
import { formatDateTime } from "@/shared/utils/date";
import { relativeTime } from "@/modules/ai-actions/presentation/utils/aiActionDisplay";

interface AiActionWhenProps extends HTMLChakraProps<"time"> {
  at: string;
}

/** "há 14 min": how long ago, with the exact moment on hover. */
export const AiActionWhen = memo(function AiActionWhen({
  at,
  ...props
}: AiActionWhenProps) {
  const { t, i18n } = useTranslation("aiActions");
  return (
    <chakra.time
      dateTime={at}
      title={formatDateTime(at)}
      fontSize="xs"
      color="text.secondary"
      textStyle="numeric"
      whiteSpace="nowrap"
      {...props}
    >
      {relativeTime(at, i18n.language) ?? t("time.now")}
    </chakra.time>
  );
});
