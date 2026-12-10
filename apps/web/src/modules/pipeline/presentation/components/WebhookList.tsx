import { memo, type ReactNode } from "react";
import { chakra, Flex, Icon, Stack, Text } from "@chakra-ui/react";
import { useTranslation } from "react-i18next";
import { Switch } from "@/components/ui/switch";
import { TagDot, type TagWithCount } from "@/modules/contacts";
import type {
  PipelineStage,
  PipelineWebhook,
} from "@/modules/pipeline/domain/entities/Pipeline";
import { timeAgo } from "@/modules/pipeline/presentation/utils/pipelineWebhooks";
import {
  FiArrowRight,
  FiChevronRight,
  FiCode,
  FiKanban,
  FiUser,
  FiWebhook,
  type IconType,
} from "@/shared/components/icons";
import { DOTTED_GROUND } from "@/modules/pipeline/presentation/utils/webhookDisplay";
import { EmptyState } from "@/shared/components/ui/EmptyState";
import { Dot, GlyphTile, WebhookTagChips, WebhookTile } from "./WebhookParts";

interface WebhookListProps {
  webhooks: PipelineWebhook[];
  stages: readonly PipelineStage[];
  tags: ReadonlyMap<string, TagWithCount>;
  now: number;
  onOpen: (id: string) => void;
  onToggle: (webhook: PipelineWebhook, isActive: boolean) => void;
}

/** The origin's webhooks as cards: how many came in, on or paused, and the
 *  way each submission goes (JSON → contact → deal). With none, the modal's
 *  footer holds the way to the first. */
export function WebhookList({
  webhooks,
  stages,
  tags,
  now,
  onOpen,
  onToggle,
}: WebhookListProps) {
  const { t } = useTranslation("pipeline");
  if (webhooks.length === 0) {
    return (
      <Flex flex="1" align="center" justify="center">
        <EmptyState
          icon={FiWebhook}
          title={t("webhooks.empty.title")}
          description={t("webhooks.empty.description")}
          size="sm"
        />
      </Flex>
    );
  }
  const active = webhooks.filter((webhook) => webhook.isActive).length;
  return (
    <Stack gap="3" data-cy="pipeline-webhook-list">
      <Text fontSize="xs" color="text.muted" data-cy="pipeline-webhook-counts">
        {t("webhooks.count", { count: webhooks.length })} •{" "}
        {t("webhooks.active", { count: active })}
      </Text>
      {webhooks.map((webhook) => (
        <WebhookCard
          key={webhook.id}
          webhook={webhook}
          stages={stages}
          tags={tags}
          now={now}
          onOpen={onOpen}
          onToggle={onToggle}
        />
      ))}
    </Stack>
  );
}

interface WebhookCardProps {
  webhook: PipelineWebhook;
  stages: readonly PipelineStage[];
  tags: ReadonlyMap<string, TagWithCount>;
  now: number;
  onOpen: (id: string) => void;
  onToggle: (webhook: PipelineWebhook, isActive: boolean) => void;
}

const WebhookCard = memo(function WebhookCard({
  webhook,
  stages,
  tags,
  now,
  onOpen,
  onToggle,
}: WebhookCardProps) {
  const { t, i18n } = useTranslation("pipeline");
  const isMuted = !webhook.isActive;
  const stage =
    stages.find((item) => item.id === webhook.stageId) ??
    stages.find((item) => item.kind === "ENTRY");
  return (
    <Stack
      gap="0"
      borderRadius="xl"
      borderWidth="1px"
      borderColor="border.subtle"
      bg="bg.surface"
      overflow="hidden"
      data-cy="pipeline-webhook-card"
    >
      <Flex align="center" gap="3" px="3" py="2.5">
        <WebhookTile isActive={webhook.isActive} />
        <Stack gap="0" flex="1" minW={0}>
          <Text
            fontSize="sm"
            fontWeight="semibold"
            color="text.primary"
            truncate
          >
            {webhook.name}
          </Text>
          <Text fontSize="xs" color="text.muted" truncate>
            <ReceivedLine webhook={webhook} now={now} locale={i18n.language} />
          </Text>
        </Stack>
        <Flex
          align="center"
          gap="1.5"
          fontSize="xs"
          color="text.secondary"
          flexShrink={0}
        >
          <Dot color={webhook.isActive ? "status.success.fg" : "text.muted"} />
          {t(
            webhook.isActive
              ? "webhooks.status.active"
              : "webhooks.status.paused",
          )}
        </Flex>
        <Switch
          size="sm"
          checked={webhook.isActive}
          onCheckedChange={({ checked }) => onToggle(webhook, checked)}
          inputProps={{
            "aria-label": t("webhooks.toggle", { name: webhook.name }),
          }}
          data-cy="pipeline-webhook-active"
        />
      </Flex>
      <chakra.button
        type="button"
        aria-label={t("webhooks.open", { name: webhook.name })}
        onClick={() => onOpen(webhook.id)}
        display="flex"
        alignItems="center"
        gap="2"
        px="3"
        py="2"
        borderTopWidth="1px"
        borderColor="border.subtle"
        textAlign="start"
        {...DOTTED_GROUND}
        _hover={{ bg: "bg.hover" }}
        _focusVisible={{
          outline: "2px solid",
          outlineColor: "border.focus",
          outlineOffset: "-2px",
        }}
        data-cy="pipeline-webhook-open"
      >
        <Flex
          flex="1"
          minW={0}
          align="center"
          gap="1.5"
          wrap="wrap"
          opacity={isMuted ? 0.7 : 1}
        >
          <FlowStep
            icon={FiCode}
            label={t("webhooks.flow.json")}
            isMuted={isMuted}
          >
            <Text as="span" fontSize="xs" color="text.muted">
              {t("webhooks.flow.fields", { count: webhook.fields.length })}
            </Text>
          </FlowStep>
          <FlowArrow />
          <FlowStep
            icon={FiUser}
            label={t("webhooks.flow.contact")}
            isMuted={isMuted}
          >
            <WebhookTagChips
              tagIds={webhook.contactTagIds}
              tags={tags}
              max={2}
            />
          </FlowStep>
          {webhook.mode === "CONTACT_AND_DEAL" && stage ? (
            <>
              <FlowArrow />
              <FlowStep
                icon={FiKanban}
                label={t("webhooks.flow.deal")}
                isMuted={isMuted}
              >
                <Flex as="span" align="center" gap="1.5" minW={0}>
                  <TagDot color={stage.color} />
                  <Text
                    as="span"
                    fontSize="xs"
                    fontWeight="medium"
                    color="text.primary"
                    truncate
                  >
                    {stage.name}
                  </Text>
                </Flex>
              </FlowStep>
            </>
          ) : null}
        </Flex>
        <Icon boxSize="4" color="text.muted" aria-hidden>
          <FiChevronRight />
        </Icon>
      </chakra.button>
    </Stack>
  );
});

/** "38 recebidos · último há 42 min", or "Nenhum envio ainda". */
export function ReceivedLine({
  webhook,
  now,
  locale,
}: {
  webhook: PipelineWebhook;
  now: number;
  locale: string;
}) {
  const { t } = useTranslation("pipeline");
  if (webhook.receivedCount === 0 || !webhook.lastReceivedAt) {
    return <>{t("webhooks.never")}</>;
  }
  const ago = timeAgo(webhook.lastReceivedAt, now, locale);
  return (
    <>
      {t("webhooks.received", { count: webhook.receivedCount })} ·{" "}
      {ago ? t("webhooks.lastAt", { ago }) : t("webhooks.lastNow")}
    </>
  );
}

function FlowStep({
  icon,
  label,
  isMuted,
  children,
}: {
  icon: IconType;
  label: string;
  isMuted: boolean;
  children?: ReactNode;
}) {
  return (
    <Flex
      as="span"
      align="center"
      gap="1.5"
      h="7"
      px="1.5"
      pe="2"
      minW={0}
      borderRadius="md"
      borderWidth="1px"
      borderColor="border.subtle"
      bg="bg.surface"
    >
      <GlyphTile icon={icon} isMuted={isMuted} />
      <Text as="span" fontSize="xs" fontWeight="semibold" color="text.primary">
        {label}
      </Text>
      {children}
    </Flex>
  );
}

function FlowArrow() {
  return (
    <Icon boxSize="3" color="text.muted" aria-hidden>
      <FiArrowRight />
    </Icon>
  );
}
