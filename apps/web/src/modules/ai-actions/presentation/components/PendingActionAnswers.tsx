import type { ReactNode } from "react";
import { isAiActionRunning } from "@pingo/shared-types";
import { Button, Flex, Icon, IconButton } from "@chakra-ui/react";
import { useTranslation } from "react-i18next";
import {
  FiCheck,
  FiCornerUpLeft,
  FiEdit2,
  FiUser,
  FiX,
} from "@/shared/components/icons";
import { StatusBadge } from "@/shared/components/ui/StatusBadge";
import type { AiAction } from "@/modules/ai-actions/domain/entities/AiAction";
import type { useAiActionDecisions } from "@/modules/ai-actions/presentation/hooks/useAiActionDecisions";
import {
  isOpenHandoff,
  isUnconfirmed,
  refuseLabel,
} from "@/modules/ai-actions/presentation/utils/aiActionDisplay";

interface PendingActionAnswersProps {
  action: AiAction;
  /** Only an ADMIN says yes. */
  canApprove: boolean;
  decisions: ReturnType<typeof useAiActionDecisions>;
  onAdjust: (action: AiAction) => void;
  onOpen: (action: AiAction) => void;
}

/**
 * The answers on a line of Pendentes. One that stopped midway is answered in
 * its modal, which says what to check first; one that is running has none.
 */
export function PendingActionAnswers({
  action,
  canApprove,
  decisions,
  onAdjust,
  onOpen,
}: PendingActionAnswersProps) {
  const { t } = useTranslation("aiActions");
  const { busy, approve, refuse, assume, giveBack } = decisions;
  const answering = busy?.id === action.id ? busy.decision : null;

  if (isAiActionRunning(action.status))
    return <StatusBadge status="info" label={t("statuses.executing")} />;

  if (isUnconfirmed(action))
    return (
      <Button size="xs" variant="outline" onClick={() => onOpen(action)}>
        {t("pending.check")}
      </Button>
    );

  const iconAnswer = (
    label: string,
    icon: ReactNode,
    onClick: () => void,
    loading = false,
  ) => (
    <IconButton
      size="xs"
      variant="outline"
      aria-label={label}
      title={label}
      onClick={onClick}
      loading={loading}
      disabled={busy !== null}
    >
      <Icon boxSize={3.5}>{icon}</Icon>
    </IconButton>
  );

  return (
    <Flex
      gap="1.5"
      justify="flex-end"
      onClick={(event) => event.stopPropagation()}
    >
      {isOpenHandoff(action) ? (
        <>
          {iconAnswer(
            t("pending.giveBack"),
            <FiCornerUpLeft />,
            () => giveBack(action),
            answering === "close",
          )}
          <Button
            size="xs"
            variant="outline"
            onClick={() => assume(action)}
            loading={answering === "assume"}
            disabled={busy !== null}
          >
            <Icon boxSize={3.5}>
              <FiUser />
            </Icon>
            {t("pending.assume")}
          </Button>
        </>
      ) : (
        <>
          {iconAnswer(
            t(refuseLabel(action)),
            <FiX />,
            () => refuse(action),
            answering === "refuse",
          )}
          {iconAnswer(t("adjust.title"), <FiEdit2 />, () => onAdjust(action))}
          {canApprove ? (
            <Button
              size="xs"
              onClick={() => approve(action)}
              loading={answering === "approve"}
              disabled={busy !== null}
            >
              <Icon boxSize={3.5}>
                <FiCheck />
              </Icon>
              {t("pending.approve")}
            </Button>
          ) : null}
        </>
      )}
    </Flex>
  );
}
