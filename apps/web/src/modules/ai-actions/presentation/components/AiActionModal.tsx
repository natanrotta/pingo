import { useAuth } from "@/modules/auth";
import type { ReactNode } from "react";
import { Button, Flex, Icon, Skeleton, Stack, Text } from "@chakra-ui/react";
import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { FiCheck, FiExternalLink } from "@/shared/components/icons";
import { AgentAvatar } from "@/shared/components/ui/AgentAvatar";
import { AppModal } from "@/shared/components/ui/AppModal";
import { Notice } from "@/shared/components/ui/Notice";
import { StatusBadge } from "@/shared/components/ui/StatusBadge";
import type { AiAction } from "@/modules/ai-actions/domain/entities/AiAction";
import { AiActionBody } from "@/modules/ai-actions/presentation/components/AiActionBody";
import { AiActionTimeline } from "@/modules/ai-actions/presentation/components/AiActionTimeline";
import { useAiActionDecisions } from "@/modules/ai-actions/presentation/hooks/useAiActionDecisions";
import { useAiAction } from "@/modules/ai-actions/presentation/hooks/useAiActions";
import {
  chatPathOf,
  dealPathOf,
  handedOver,
  isApprovalRequest,
  isOpenHandoff,
  STATUS_TONES,
} from "@/modules/ai-actions/presentation/utils/aiActionDisplay";

const MODE_TONES = {
  direct: "neutral",
  approval: "warning",
  handoff: "info",
} as const;

interface AiActionModalProps {
  /** The line that was clicked: the header shows it while the rest loads. */
  action: AiAction | null;
  onClose: () => void;
}

/**
 * An action of an agent: who asked, why, the body the agent wrote, what
 * happened to it, and the answer when it still waits for one. The layout and
 * the three answers are fixed; only the body is the agent's.
 */
export function AiActionModal({ action: line, onClose }: AiActionModalProps) {
  const { t } = useTranslation("aiActions");
  const { t: tCommon } = useTranslation("common");
  const detailQuery = useAiAction(line?.id ?? null);
  const admin = useAuth().user?.active?.role === "ADMIN";
  const { approve, refuse, assume, busy } = useAiActionDecisions(onClose);
  const detail = detailQuery.data;
  // The detail is the newer of the two: the line may be a poll behind.
  const action = detail ?? line;

  if (!action) return null;

  const isApproval = isApprovalRequest(action);
  const isHandoff = isOpenHandoff(action);
  const handed = handedOver(action);
  const chatPath = chatPathOf(action);
  const dealPath = dealPathOf(action);
  const kindLabel =
    action.kind === "handoff"
      ? t("types.handoff")
      : t(`kinds.${action.kind}.label`);

  const hint = isApproval
    ? handed
      ? t(`action.refuseHint.${handed}`)
      : null
    : isHandoff
      ? t("action.assumeHint")
      : null;

  return (
    <AppModal
      isOpen
      onClose={onClose}
      size="lg"
      scrollBehavior="inside"
      title={action.title}
      description={`${action.agent.name} · ${kindLabel}`}
      titleIcon={
        <AgentAvatar
          color={action.agent.color}
          name={action.agent.name}
          size={36}
        />
      }
      titleAfter={
        <Flex align="center" gap="1.5" wrap="wrap">
          <StatusBadge
            status={MODE_TONES[action.mode]}
            label={t(`types.${action.mode}`)}
            hideDot
          />
          <StatusBadge
            status={STATUS_TONES[action.status]}
            label={t(`statuses.${action.status}`)}
          />
        </Flex>
      }
      isLocked={busy !== null}
      footerLeft={
        hint ? (
          <Text fontSize="xs" color="text.muted" alignSelf="center">
            {hint}
          </Text>
        ) : undefined
      }
      cancelActionLabel={
        isApproval ? t("pending.refuse") : tCommon("actions.close")
      }
      onCancelAction={isApproval ? () => refuse(action) : undefined}
      isCancelLoading={busy?.decision === "refuse"}
      primaryActionLabel={
        admin && isApproval
          ? t("pending.approve")
          : isHandoff
            ? t("pending.assume")
            : undefined
      }
      primaryActionIcon={
        admin && isApproval ? (
          <Icon boxSize={3.5}>
            <FiCheck />
          </Icon>
        ) : undefined
      }
      onPrimaryAction={
        admin && isApproval
          ? () => approve(action)
          : isHandoff
            ? () => assume(action)
            : undefined
      }
      isPrimaryLoading={
        busy?.decision === "approve" || busy?.decision === "assume"
      }
      isPrimaryDisabled={busy?.decision === "refuse"}
    >
      <Stack gap="5" data-cy="ai-action-modal">
        {action.summary ? (
          <Text fontSize="sm" color="text.secondary">
            {action.summary}
          </Text>
        ) : null}

        {action.status === "failed" && action.error ? (
          <Notice tone="error" title={t("action.error")}>
            {action.error}
          </Notice>
        ) : null}

        {action.reason ? (
          <Section label={t("action.reason")}>
            <Text fontSize="sm" whiteSpace="pre-wrap" lineHeight="1.55">
              {action.reason}
            </Text>
          </Section>
        ) : null}

        {isApproval && detail?.approvalEffect ? (
          <Section label={t("action.approvalEffect")}>
            <Text
              fontSize="sm"
              whiteSpace="pre-wrap"
              lineHeight="1.55"
              data-cy="ai-action-approval-effect"
            >
              {detail.approvalEffect}
            </Text>
          </Section>
        ) : null}

        {chatPath || dealPath ? (
          <Flex gap="2" wrap="wrap">
            {chatPath ? (
              <Button asChild variant="outline" size="sm">
                <Link to={chatPath}>
                  {t("action.openChat")}
                  <Icon boxSize={3.5} color="text.muted">
                    <FiExternalLink />
                  </Icon>
                </Link>
              </Button>
            ) : null}
            {dealPath ? (
              <Button asChild variant="outline" size="sm">
                <Link to={dealPath}>
                  {t("action.openDeal")}
                  <Icon boxSize={3.5} color="text.muted">
                    <FiExternalLink />
                  </Icon>
                </Link>
              </Button>
            ) : null}
          </Flex>
        ) : null}

        {detail ? (
          <>
            {detail.body && detail.body.blocks.length > 0 ? (
              <AiActionBody blocks={detail.body.blocks} />
            ) : null}
            <Section label={t("action.timeline")}>
              <AiActionTimeline action={detail} />
            </Section>
          </>
        ) : detailQuery.isError ? (
          <Notice tone="error" title={t("action.loadError.title")}>
            {t("action.loadError.description")}
          </Notice>
        ) : (
          <Stack gap="2.5" aria-hidden data-cy="ai-action-skeleton">
            <Skeleton h="4" w="80%" />
            <Skeleton h="4" w="60%" />
            <Skeleton h="16" />
          </Stack>
        )}
      </Stack>
    </AppModal>
  );
}

function Section({ label, children }: { label: string; children: ReactNode }) {
  return (
    <Stack gap="1.5">
      <Text textStyle="overline" color="text.muted">
        {label}
      </Text>
      {children}
    </Stack>
  );
}
