import { useTranslation } from "react-i18next";
import type { AgentRefDTO } from "@pingo/shared-types";
import { Field } from "@/components/ui/field";
import { useUserAvatarRef } from "@/modules/auth";
import type { DealCard } from "@/modules/pipeline/domain/entities/Pipeline";
import { useDealAssignee } from "@/modules/pipeline/presentation/hooks/useDealAssignee";
import { AssigneeMenu } from "@/shared/components/ui/AssigneeMenu";

interface DealAssigneeFieldProps {
  deal: Pick<DealCard, "id" | "assignee">;
  pipelineId: string;
  /** The agents a deal can go to (the active ones). */
  agents: readonly AgentRefDTO[];
}

/** Who the deal is with, in its modal. A choice is saved at once, apart from
 *  the modal's own save. */
export function DealAssigneeField({
  deal,
  pipelineId,
  agents,
}: DealAssigneeFieldProps) {
  const { t } = useTranslation("common");
  const { assign, isSaving } = useDealAssignee(pipelineId, deal.id);
  const userAvatarRef = useUserAvatarRef();
  return (
    <Field label={t("assignee.label")}>
      <AssigneeMenu
        variant="field"
        portalled={false}
        value={deal.assignee}
        agents={agents}
        userAvatarRef={userAvatarRef}
        onChange={assign}
        isBusy={isSaving}
        dataCy="pipeline-deal-assignee"
      />
    </Field>
  );
}
