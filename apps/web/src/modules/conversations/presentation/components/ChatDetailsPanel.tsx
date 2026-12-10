import type { ComponentType } from "react";
import { Button, chakra, Flex, Icon, Stack } from "@chakra-ui/react";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router-dom";
import {
  FiCopy,
  FiFlask,
  FiSmartphone,
  FiTrash2,
} from "@/shared/components/icons";
import { ChatAvatar } from "@/shared/components/ui/ChatAvatar";
import { useNotify } from "@/shared/hooks/useNotify";
import { formatFullPhone } from "@/shared/utils/phone";
import { ROUTE_PATHS } from "@/app/router/RoutePaths";
import type { Device } from "@/modules/devices";
import type { MessagingWindow } from "@/modules/conversations/presentation/hooks/useMessagingWindow";
import { chatTitle } from "@/modules/conversations/presentation/utils/chatTitle";
import { waitingTime } from "@/modules/conversations/presentation/utils/waitingTime";
import type { Chat } from "@/modules/conversations/domain/entities/Conversation";

const devicePath = (id: string) =>
  ROUTE_PATHS.deviceDetail.replace(":id", encodeURIComponent(id));

/** How the person is reached: the number, or the Instagram `@`. */
function contactOf(chat: Chat): string | null {
  if (chat.username) return `@${chat.username}`;
  if (chat.phone) return formatFullPhone(chat.phone);
  return null;
}

interface DetailsActionProps {
  icon: ComponentType;
  label: string;
  onClick: () => void;
  /** An action that destroys something, in the error color. */
  isDanger?: boolean;
  dataCy: string;
}

function DetailsAction({
  icon: Glyph,
  label,
  onClick,
  isDanger = false,
  dataCy,
}: DetailsActionProps) {
  return (
    <Button
      type="button"
      size="sm"
      variant={isDanger ? ("dangerOutline" as "outline") : "outline"}
      onClick={onClick}
      data-cy={dataCy}
    >
      <Icon boxSize="3.5" aria-hidden>
        <Glyph />
      </Icon>
      {label}
    </Button>
  );
}

interface ChatDetailsPanelProps {
  chat: Chat;
  device: Pick<Device, "id" | "name" | "type">;
  /** `null` when the channel has none. */
  messagingWindow: MessagingWindow | null;
  /** The server's clock, to count the wait. */
  now: number;
  /** "Apagar conversa": asks first (the caller confirms). */
  onDeleteChat?: () => void;
}

/**
 * The "Conversa" tab of the chat's contact: who it is with, the channel, the
 * device, the window and the wait, and where to go from here. The Sandbox
 * opens with no recipient filled in: a number never goes in a URL.
 */
export function ChatDetailsPanel({
  chat,
  device,
  messagingWindow,
  now,
  onDeleteChat,
}: ChatDetailsPanelProps) {
  const { t } = useTranslation("conversations");
  const { t: tc } = useTranslation("common");
  const navigate = useNavigate();
  const { showSuccess } = useNotify();
  const contact = contactOf(chat);
  const channel = tc(`deviceType.${chat.type}`);

  const windowValue = !messagingWindow
    ? t("details.notApplicable")
    : messagingWindow.state === "open"
      ? t("details.windowLeft", {
          hours: Math.floor(messagingWindow.minutesLeft / 60),
          minutes: String(messagingWindow.minutesLeft % 60).padStart(2, "0"),
        })
      : t("window.closed");

  const facts = [
    {
      label: t("details.channel"),
      value: chat.isGroup ? t("details.channelGroup", { channel }) : channel,
    },
    { label: t("details.device"), value: device.name },
    { label: t("details.window"), value: windowValue },
    {
      label: t("details.waiting"),
      value: chat.waitingSince
        ? t("details.waitingFor", {
            time: waitingTime(chat.waitingSince, now, t),
          })
        : t("details.notWaiting"),
    },
  ];

  const handleCopy = async () => {
    if (!contact) return;
    try {
      await navigator.clipboard.writeText(contact);
      showSuccess(t("details.copied"));
    } catch {
      // Clipboard unavailable (an insecure origin): nothing to surface, as
      // `CopyButton` does.
    }
  };

  return (
    <Stack gap="5" data-cy="chat-details">
      <Flex align="center" gap="3" minW={0}>
        <ChatAvatar
          size="md"
          name={chat.isGroup ? null : chat.name}
          src={chat.avatarUrl}
          avatarRef={chat.avatarRef}
          groupSeed={chat.id}
          isGroup={chat.isGroup}
          channel={chat.type}
          channelLabel={channel}
        />
        <Flex direction="column" minW={0} lineHeight="1.35">
          <chakra.span
            fontSize="md"
            fontWeight="600"
            color="text.primary"
            truncate
          >
            {chatTitle(chat, t)}
          </chakra.span>
          {contact ? (
            <chakra.span textStyle="mono" fontSize="xs" color="text.muted">
              {contact}
            </chakra.span>
          ) : null}
        </Flex>
      </Flex>
      <chakra.dl
        borderWidth="1px"
        borderColor="border.subtle"
        borderRadius="xl"
        bg="bg.surface"
        overflow="hidden"
      >
        {facts.map(({ label, value }, index) => (
          <Flex
            key={label}
            justify="space-between"
            gap="3"
            px="4"
            py="3"
            fontSize="sm"
            borderTopWidth={index === 0 ? 0 : "1px"}
            borderColor="border.subtle"
          >
            <chakra.dt color="text.muted">{label}</chakra.dt>
            <chakra.dd
              textAlign="end"
              fontWeight="500"
              color="text.primary"
              minW={0}
              wordBreak="break-word"
            >
              {value}
            </chakra.dd>
          </Flex>
        ))}
      </chakra.dl>
      <Flex gap="2" wrap="wrap">
        <DetailsAction
          icon={FiSmartphone}
          label={t("details.openDevice")}
          dataCy="chat-details-device"
          onClick={() => navigate(devicePath(device.id))}
        />
        <DetailsAction
          icon={FiFlask}
          label={t("details.sandbox")}
          dataCy="chat-details-sandbox"
          onClick={() => navigate(`${devicePath(device.id)}?tab=sandbox`)}
        />
        {contact ? (
          <DetailsAction
            icon={FiCopy}
            label={t("details.copy")}
            dataCy="chat-details-copy"
            onClick={() => void handleCopy()}
          />
        ) : null}
        {onDeleteChat ? (
          <DetailsAction
            icon={FiTrash2}
            label={t("deleteChat.action")}
            dataCy="chat-details-delete"
            isDanger
            onClick={onDeleteChat}
          />
        ) : null}
      </Flex>
    </Stack>
  );
}
