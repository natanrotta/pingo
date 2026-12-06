import { useState } from "react";
import { Stack } from "@chakra-ui/react";
import { useTranslation } from "react-i18next";
import {
  MAX_DEAL_DESCRIPTION_LENGTH,
  MAX_DEAL_VALUE_CENTS,
} from "@pingo/shared-types";
import type { DealCard } from "@/modules/pipeline/domain/entities/Pipeline";
import { useUpdateDeal } from "@/modules/pipeline/presentation/hooks/usePipelineDeals";
import { MoneyField } from "@/shared/components/forms/MoneyField";
import { RichTextField } from "@/shared/components/forms/RichTextField";

interface DealFieldsProps {
  /** Mount one per deal (`key`): the fields start from it. */
  deal: DealCard;
  pipelineId: string;
}

/** The deal's value and description, in the drawer: each saved as its field
 *  is left, when it changed. */
export function DealFields({ deal, pipelineId }: DealFieldsProps) {
  const { t } = useTranslation("pipeline");
  const update = useUpdateDeal(pipelineId);
  const [valueCents, setValueCents] = useState(deal.valueCents);
  const [description, setDescription] = useState(deal.description);

  const saveValue = () => {
    if (valueCents === deal.valueCents) return;
    update.mutate({ id: deal.id, input: { valueCents } });
  };
  const saveDescription = () => {
    if (description === deal.description) return;
    if ((description?.length ?? 0) > MAX_DEAL_DESCRIPTION_LENGTH) return;
    update.mutate({ id: deal.id, input: { description } });
  };

  return (
    <Stack gap="4">
      <MoneyField
        label={t("deals.fields.value")}
        value={valueCents}
        onChange={setValueCents}
        onBlur={saveValue}
        max={MAX_DEAL_VALUE_CENTS}
        data-cy="pipeline-drawer-value"
      />
      <RichTextField
        label={t("deals.fields.description")}
        placeholder={t("deals.fields.descriptionPlaceholder")}
        value={description}
        onChange={setDescription}
        onBlur={saveDescription}
        maxLength={MAX_DEAL_DESCRIPTION_LENGTH}
        data-cy="pipeline-drawer-description"
      />
    </Stack>
  );
}
