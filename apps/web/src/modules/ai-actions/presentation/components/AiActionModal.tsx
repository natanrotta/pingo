import { useAuth } from "@/modules/auth";
import { useCallback, useState, type ReactNode } from "react";
import { Button, Flex, Icon, Skeleton, Stack, Text } from "@chakra-ui/react";
import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { FiCheck, FiExternalLink } from "@/shared/components/icons";
import { AgentAvatar } from "@/shared/components/ui/AgentAvatar";
import { AppModal } from "@/shared/components/ui/AppModal";
import { Notice } from "@/shared/components/ui/Notice";
import { StatusBadge } from "@/shared/components/ui/StatusBadge";
import type { AiAction } from "@/modules/ai-actions/domain/entities/AiAction";
import { AdjustActionModal } from "@/modules/ai-actions/presentation/components/AdjustActionModal";
import { AiActionBody } from "@/modules/ai-actions/presentation/components/AiActionBody";
import { AiActionTimeline } from "@/modules/ai-actions/presentation/components/AiActionTimeline";
import { AiActionWork } from "@/modules/ai-actions/presentation/components/AiActionWork";
import { useAiActionDecisions } from "@/modules/ai-actions/presentation/hooks/useAiActionDecisions";
import {
  type AiActionDecision,
  useAiAction,
} from "@/modules/ai-actions/presentation/hooks/useAiActions";
import {
  chatPathOf,
  dealPathOf,
  isApprovalRequest,
  isOpenHandoff,
  isUnconfirmed,
  refuseLabel,
  STATUS_TONES,
} from "@/modules/ai-actions/presentation/utils/aiActionDisplay";

const MODE_TONES = {
  direct: "neutral",
  approval: "warning",
  handoff: "info",
} as const;

/** The answers of the footer's first button. */
const NO_ANSWERS: readonly AiActionDecision[] = ["refuse", "close", "retry"];

interface AiActionModalProps {
  /** The line that was clicked: the header shows it while the rest loads. */
  action: AiAction | null;
  onClose: () => void;
}

/**
 * An action of an agent: who asked, why, the body the agent wrote, what
 * happened to it, and the answers when it still waits for one. The layout and
 * the answers are fixed; only the body is the agent's.
 */
export function AiActionModal({ action: line, onClose }: AiActionModalProps) {
  const { t } = useTranslation("aiActions");
  const { t: tCommon } = useTranslation("common");
  const detailQuery = useAiAction(line?.id ?? null);
  const admin = useAuth().user?.active?.role === "ADMIN";
  // The modal stays mounted from one action to the next: closing clears it.
  const [adjustingId, setAdjustingId] = useState<string | null>(null);
  const close = useCallback(() => {
    setAdjustingId(null);
    onClose();
  }, [onClose]);
  const { approve, refuse, adjust, assume, giveBack, confirm, retry, busy } =
    useAiActionDecisions(close);
  const detail = detailQuery.data;
  // The detail is the newer of the two: the line may be a poll behind.
  const action = detail ?? line;

  if (!action) return null;

  const isApproval = isApprovalRequest(action);
  const isHandoff = isOpenHandoff(action);

  const chatPath = chatPathOf(action);
  const dealPath = dealPathOf(action);
  const kindLabel =
    action.kind === "handoff"
      ? t("types.handoff")
      : t(`kinds.${action.kind}.label`);

  // The two answers of what waits; an action that is over only closes.
  const answers = isApproval
    ? {
        no: { label: t(refuseLabel(action)), run: () => refuse(action) },
        yes: admin && {
          label: t("pending.approve"),
          run: () => approve(action),
        },
      }
    : isHandoff
      ? {
          no: { label: t("pending.giveBack"), run: () => giveBack(action) },
          yes: { label: t("pending.assume"), run: () => assume(action) },
        }
      : admin && isUnconfirmed(action)
        ? {
            no: { label: t("pending.retry"), run: () => retry(action) },
            yes: { label: t("pending.confirm"), run: () => confirm(action) },
          }
        : null;
  const isSayingNo = busy !== null && NO_ANSWERS.includes(busy.decision);

  return (
    <AppModal
      isOpen
      onClose={close}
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
        isApproval ? (
          <Button
            variant="ghost"
            onClick={() => setAdjustingId(action.id)}
            disabled={busy !== null}
          >
            {t("adjust.title")}
          </Button>
        ) : isHandoff ? (
          <Text fontSize="xs" color="text.muted" alignSelf="center">
            {t("action.assumeHint")}
          </Text>
        ) : undefined
      }
      cancelActionLabel={answers?.no.label ?? tCommon("actions.close")}
      onCancelAction={answers?.no.run}
      isCancelLoading={isSayingNo}
      primaryActionLabel={(answers?.yes || undefined)?.label}
      primaryActionIcon={
        admin && isApproval ? (
          <Icon boxSize={3.5}>
            <FiCheck />
          </Icon>
        ) : undefined
      }
      onPrimaryAction={(answers?.yes || undefined)?.run}
      isPrimaryLoading={
        busy !== null && !isSayingNo && busy.decision !== "adjust"
      }
      isPrimaryDisabled={busy !== null}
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

        {isUnconfirmed(action) ? (
          <Notice title={t("action.unconfirmed.title")}>
            {t(`action.unconfirmed.${admin ? "description" : "adminOnly"}`)}
          </Notice>
        ) : null}

        {action.decisionReason ? (
          <Section label={t("action.decisionReason")}>
            <Text fontSize="sm" whiteSpace="pre-wrap" lineHeight="1.55">
              {action.decisionReason}
            </Text>
          </Section>
        ) : null}

        {action.reason ? (
          <Section label={t("action.reason")}>
            <Text fontSize="sm" whiteSpace="pre-wrap" lineHeight="1.55">
              {action.reason}
            </Text>
          </Section>
        ) : null}

        {detail?.work ? (
          <Section label={t("action.work")}>
            <AiActionWork
              work={detail.work}
              agentId={admin ? detail.agent.id : undefined}
            />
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
      {isApproval && adjustingId === action.id ? (
        <AdjustActionModal
          action={action}
          isSending={busy?.decision === "adjust"}
          onClose={() => setAdjustingId(null)}
          onSubmit={(reason) => adjust(action, reason)}
        />
      ) : null}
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
