import { useMemo } from "react";
import { Flex, Text } from "@chakra-ui/react";
import { useTranslation } from "react-i18next";
import { ChatAvatar } from "@/shared/components/ui/ChatAvatar";
import type { DataTableColumn } from "@/shared/components/ui/DataTable";
import {
  StatusBadge,
  type StatusTone,
} from "@/shared/components/ui/StatusBadge";
import { formatTime } from "@/shared/utils/date";
import type {
  EmailRecipient,
  EmailRecipientEventType,
  EmailRecipientStatus,
} from "@/modules/email-marketing/domain/entities/EmailMarketing";
import { shortDayTime } from "@/modules/email-marketing/presentation/utils/campaignDisplay";

const TONES: Record<EmailRecipientStatus, StatusTone> = {
  QUEUED: "neutral",
  SENDING: "info",
  SENT: "info",
  DELIVERED: "success",
  BOUNCED: "error",
  COMPLAINED: "error",
  FAILED: "error",
  SUPPRESSED: "warning",
  SKIPPED: "neutral",
};

/** An open and a click happen again; the rest, once. */
const canRepeat = (event: EmailRecipientEventType) =>
  event === "OPENED" || event === "CLICKED";

/** The columns of a campaign's recipients: who and in what status, and then
 *  what they did or, filtered by one event, when it happened and how often. */
export function useRecipientColumns(
  event: EmailRecipientEventType | null,
): DataTableColumn<EmailRecipient>[] {
  const { t } = useTranslation("emailMarketing");
  return useMemo(() => {
    const moment = (at: string | null | undefined) => (
      <Text
        fontSize="sm"
        color="text.secondary"
        fontVariantNumeric="tabular-nums"
      >
        {at ? shortDayTime(at) : "—"}
      </Text>
    );
    const who: DataTableColumn<EmailRecipient>[] = [
      {
        key: "contact",
        header: t("recipients.contact"),
        width: "minmax(220px, 2.2fr)",
        render: (recipient) => (
          <Flex align="center" gap="3" minW={0}>
            <ChatAvatar name={recipient.name ?? recipient.email} size="md" />
            <Flex direction="column" minW={0} lineHeight="1.35">
              <Text fontSize="sm" fontWeight="500" truncate>
                {recipient.name ?? t("recipients.deleted")}
              </Text>
              <Text fontSize="xs" color="text.muted" truncate>
                {recipient.email}
              </Text>
            </Flex>
          </Flex>
        ),
      },
      {
        key: "status",
        header: t("recipients.status"),
        width: "minmax(130px, 1fr)",
        render: (recipient) => (
          <StatusBadge
            status={TONES[recipient.status]}
            label={t(`recipients.statuses.${recipient.status}`)}
            title={
              recipient.error
                ? t(`recipients.errors.${recipient.error}`, {
                    defaultValue: recipient.error,
                  })
                : undefined
            }
          />
        ),
      },
    ];
    if (event) {
      return [
        ...who,
        ...(canRepeat(event)
          ? ([
              {
                key: "times",
                header: t("recipients.times"),
                width: "80px",
                render: (recipient) => (
                  <Text
                    fontSize="sm"
                    color="text.secondary"
                    fontVariantNumeric="tabular-nums"
                  >
                    {recipient.event?.count ?? "—"}
                  </Text>
                ),
              },
              {
                key: "firstAt",
                header: t("recipients.firstAt"),
                width: "120px",
                render: (recipient) => moment(recipient.event?.firstAt),
              },
            ] satisfies DataTableColumn<EmailRecipient>[])
          : []),
        {
          key: "lastAt",
          header: t(canRepeat(event) ? "recipients.lastAt" : "recipients.at"),
          width: "120px",
          align: "end",
          render: (recipient) => moment(recipient.event?.lastAt),
        },
      ];
    }
    return [
      ...who,
      {
        key: "opened",
        header: t("recipients.opened"),
        width: "80px",
        render: (recipient) => (
          <Text
            fontSize="sm"
            color="text.secondary"
            fontVariantNumeric="tabular-nums"
          >
            {recipient.openedAt ? formatTime(recipient.openedAt) : "—"}
          </Text>
        ),
      },
      {
        key: "clicked",
        header: t("recipients.clicked"),
        width: "80px",
        render: (recipient) => (
          <Text
            fontSize="sm"
            color={recipient.clickedAt ? "tag.pink" : "text.secondary"}
            fontVariantNumeric="tabular-nums"
          >
            {recipient.clickedAt ? formatTime(recipient.clickedAt) : "—"}
          </Text>
        ),
      },
      {
        key: "sentAt",
        header: t("recipients.sentAt"),
        width: "120px",
        align: "end",
        render: (recipient) => (
          <Text
            fontSize="sm"
            color="text.secondary"
            fontVariantNumeric="tabular-nums"
          >
            {recipient.sentAt ? shortDayTime(recipient.sentAt) : "—"}
          </Text>
        ),
      },
    ];
  }, [t, event]);
}
