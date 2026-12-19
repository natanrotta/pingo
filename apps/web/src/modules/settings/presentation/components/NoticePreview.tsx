import { useMemo, useState } from "react";
import { Flex, Skeleton, Stack, Text } from "@chakra-ui/react";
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
  const [reply, setReply] = useState<"approve" | "decline">("approve");
  // One moment for the whole life of the preview.
  const [sentAt] = useState(() => new Date().toISOString());
  const typed = useDebounce(draft, PREVIEW_DEBOUNCE_MS);
  const replyWord = reply === "approve" ? typed.yesWord : typed.noWord;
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
    <Stack gap="2" minW="0">
      <Flex align="center" gap="2" wrap="wrap">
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
        minH="300px"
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
          bg="bg.surface"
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
        <Flex
          direction="column"
          flex="1"
          p={{ base: 3, md: 4 }}
          backgroundImage="radial-gradient({colors.border.subtle} 1px, transparent 1px)"
          backgroundSize="14px 14px"
        >
          {!canAsk ? (
            <Text fontSize="xs" color="chat.meta" textAlign="center" py="6">
              {t("approvals.preview.incomplete")}
            </Text>
          ) : preview.isError ? (
            <Notice tone="error" title={t("approvals.preview.error")}>
              {preview.error instanceof Error ? preview.error.message : null}
            </Notice>
          ) : preview.data ? (
            <Stack gap="3" opacity={preview.isPlaceholderData ? 0.6 : 1}>
              <ChatBubble
                message={bubbleOf(preview.data.text, false, sentAt)}
                compact
                channel="WHATSAPP"
                isFirst
              />
              {isApproval && replyWord ? (
                <ChatBubble
                  message={bubbleOf(replyWord, true, sentAt)}
                  compact
                  channel="WHATSAPP"
                  isFirst
                />
              ) : null}
            </Stack>
          ) : (
            <Stack gap="2" aria-hidden data-cy="approvals-preview-skeleton">
              <Skeleton h="4" w="70%" />
              <Skeleton h="4" w="55%" />
              <Skeleton h="16" w="80%" />
            </Stack>
          )}
        </Flex>
        {isApproval && canAsk && preview.data ? (
          <Stack
            bg="bg.surface"
            borderTopWidth="1px"
            borderColor="border.subtle"
            p="3"
            gap="2"
          >
            <Flex align="center" wrap="wrap" justify="space-between" gap="2">
              <Text textStyle="label">{t("approvals.preview.simulate")}</Text>
              <SegmentedControl<"approve" | "decline">
                ariaLabel={t("approvals.preview.simulate")}
                value={reply}
                onChange={setReply}
                options={[
                  { value: "approve", label: t("approvals.preview.approve") },
                  { value: "decline", label: t("approvals.preview.decline") },
                ]}
              />
            </Flex>
            <Text fontSize="xs" color="text.muted" aria-live="polite">
              {replyWord &&
                t(
                  reply === "approve"
                    ? "approvals.preview.replyNote"
                    : "approvals.preview.declineNote",
                )}
            </Text>
          </Stack>
        ) : null}
      </Flex>
    </Stack>
  );
}
