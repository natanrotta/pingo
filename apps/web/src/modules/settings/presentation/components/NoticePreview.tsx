import { useMemo, useState } from "react";
import { Box, Flex, Skeleton, Stack, Text } from "@chakra-ui/react";
import { AI_NOTICE_TYPES } from "@pingo/shared-types";
import { useTranslation } from "react-i18next";
import { ChatBubble } from "@/shared/components/chat/ChatBubble";
import type { BubbleMessage } from "@/shared/components/chat/bubbleKind";
import { DeviceTypeIcon } from "@/shared/components/ui/DeviceTypeIcon";
import { Notice } from "@/shared/components/ui/Notice";
import { SegmentedControl } from "@/shared/components/ui/SegmentedControl";
import { useDebounce } from "@/shared/hooks/useDebounce";
import { formatFullPhone } from "@/shared/utils/phone";
import { useAiNoticePreview, type AiNoticeType } from "@/modules/ai-actions";

/** Typing asks for a preview only once it pauses. */
const PREVIEW_DEBOUNCE_MS = 400;

interface NoticePreviewProps {
  /** What is on the form, saved or not. */
  draft: { body: string; yesWord: string; noWord: string };
  /** The approval message has what it needs to be sent. */
  isSendable: boolean;
  /** The notifier's number, when it is connected. */
  senderNumber: string | null;
}

const bubbleOf = (
  text: string,
  fromMe: boolean,
  sentAt: string,
): BubbleMessage => ({
  type: "text",
  content: { text },
  fromMe,
  status: null,
  sentAt,
  editedAt: null,
  deletedAt: null,
  deletedScope: null,
  reactions: [],
  error: null,
  senderName: null,
});

/**
 * Prévia: a notice as the phone shows it, written by the API from an example
 * request. The approval uses the text and the words on the form; a handoff
 * and a failure are Pingo's own and only take the type.
 */
export function NoticePreview({
  draft,
  isSendable,
  senderNumber,
}: NoticePreviewProps) {
  const { t } = useTranslation("settings");
  const [type, setType] = useState<AiNoticeType>("approval");
  // One moment for the whole life of the preview.
  const [sentAt] = useState(() => new Date().toISOString());
  const typed = useDebounce(draft, PREVIEW_DEBOUNCE_MS);
  const isApproval = type === "approval";

  const input = useMemo(
    () =>
      isApproval
        ? {
            type,
            body: typed.body,
            yesWord: typed.yesWord,
            noWord: typed.noWord,
          }
        : { type },
    [isApproval, type, typed],
  );
  const canAsk = !isApproval || isSendable;
  const preview = useAiNoticePreview(input, canAsk);

  const options = useMemo(
    () =>
      AI_NOTICE_TYPES.map((value) => ({
        value,
        label: t(`approvals.preview.types.${value}`),
      })),
    [t],
  );

  return (
    <Stack gap="3" minW="0">
      <Flex align="center" gap="2.5" wrap="wrap">
        <Text textStyle="label" color="text.primary" flex="1">
          {t("approvals.preview.title")}
        </Text>
        <SegmentedControl
          ariaLabel={t("approvals.preview.typeLabel")}
          value={type}
          onChange={setType}
          options={options}
        />
      </Flex>
      <Flex
        direction="column"
        minH="360px"
        bg="chat.bg"
        borderRadius="xl"
        borderWidth="1px"
        borderColor="border.subtle"
        overflow="hidden"
        role="region"
        aria-label={t("approvals.preview.label")}
        data-cy="approvals-preview"
      >
        <Flex
          align="center"
          gap="2.5"
          minH="52px"
          px="4"
          py="2"
          borderBottomWidth="1px"
          borderColor="border.subtle"
        >
          <DeviceTypeIcon type="WHATSAPP" boxSize={6} />
          <Flex direction="column" flex="1" minW={0} lineHeight="1.25">
            <Text fontSize="sm" fontWeight="600" color="chat.text" truncate>
              {t("approvals.preview.sender")}
            </Text>
            {senderNumber ? (
              <Text fontSize="xs" color="chat.meta" textStyle="numeric">
                {formatFullPhone(senderNumber)}
              </Text>
            ) : null}
          </Flex>
        </Flex>
        <Flex direction="column" gap="3px" flex="1" p="4">
          {!canAsk ? (
            <Text fontSize="xs" color="chat.meta" textAlign="center" py="6">
              {t("approvals.preview.incomplete")}
            </Text>
          ) : preview.isError ? (
            <Notice tone="error" title={t("approvals.preview.error")}>
              {preview.error instanceof Error ? preview.error.message : null}
            </Notice>
          ) : preview.data ? (
            <Box opacity={preview.isPlaceholderData ? 0.6 : 1}>
              <ChatBubble
                message={bubbleOf(preview.data.text, false, sentAt)}
                channel="WHATSAPP"
                isFirst
              />
              {isApproval && typed.yesWord ? (
                <ChatBubble
                  message={bubbleOf(typed.yesWord, true, sentAt)}
                  channel="WHATSAPP"
                  isFirst
                />
              ) : null}
            </Box>
          ) : (
            <Stack gap="2" aria-hidden data-cy="approvals-preview-skeleton">
              <Skeleton h="4" w="70%" />
              <Skeleton h="4" w="55%" />
              <Skeleton h="16" w="80%" />
            </Stack>
          )}
        </Flex>
        {isApproval && canAsk && preview.data ? (
          <Text fontSize="xs" color="chat.meta" textAlign="center" pb="3" px="4">
            {t("approvals.preview.replyNote")}
          </Text>
        ) : null}
      </Flex>
    </Stack>
  );
}
