import { useState } from "react";
import { Button, Flex, Stack, Text } from "@chakra-ui/react";
import { useTranslation } from "react-i18next";
import { MAX_DEAL_LOST_REASON_LENGTH } from "@pingo/shared-types";
import { useLostReasons } from "@/modules/pipeline/presentation/hooks/usePipelineDeals";
import { FormField } from "@/shared/components/forms/FormField";
import { FiCheck, FiX } from "@/shared/components/icons";
import { AppModal } from "@/shared/components/ui/AppModal";

interface CloseDealModalProps {
  isOpen: boolean;
  onClose: () => void;
  status: "WON" | "LOST";
  name: string;
  isSaving: boolean;
  /** Lost: the reason typed, trimmed (empty is none). */
  onConfirm: (lostReason: string) => void;
}

/** Won or lost, confirmed; a lost one may say why, with the account's latest
 *  reasons to pick from. */
export function CloseDealModal({
  isOpen,
  onClose,
  status,
  name,
  isSaving,
  onConfirm,
}: CloseDealModalProps) {
  const { t } = useTranslation("pipeline");
  const isLost = status === "LOST";
  const [reason, setReason] = useState("");
  const reasons = useLostReasons(isOpen && isLost);
  const suggestions = (reasons.data ?? []).filter((item) => item !== reason.trim());

  return (
    <AppModal
      isOpen={isOpen}
      onClose={onClose}
      title={t(isLost ? "deals.close.lostTitle" : "deals.close.wonTitle")}
      description={t(isLost ? "deals.close.lostDescription" : "deals.close.wonDescription", { name })}
      size="sm"
      primaryActionLabel={t(isLost ? "deals.close.lostTitle" : "deals.close.wonTitle")}
      primaryActionIcon={isLost ? <FiX aria-hidden /> : <FiCheck aria-hidden />}
      onPrimaryAction={() => onConfirm(reason.trim())}
      isPrimaryLoading={isSaving}
    >
      {isLost ? (
        <Stack gap="3">
          <FormField
            label={t("deals.close.reason")}
            value={reason}
            onChange={setReason}
            placeholder={t("deals.close.reasonPlaceholder")}
            helperText={t("deals.close.reasonHelp", { max: MAX_DEAL_LOST_REASON_LENGTH })}
            maxLength={MAX_DEAL_LOST_REASON_LENGTH}
            autoComplete="off"
          />
          {suggestions.length > 0 ? (
            <Stack gap="1.5">
              <Text fontSize="xs" color="text.muted">
                {t("deals.close.suggestions")}
              </Text>
              <Flex gap="1.5" wrap="wrap">
                {suggestions.map((item) => (
                  <Button
                    key={item}
                    size="xs"
                    variant="outline"
                    borderRadius="full"
                    onClick={() => setReason(item)}
                    data-cy="pipeline-lost-reason-suggestion"
                  >
                    {item}
                  </Button>
                ))}
              </Flex>
            </Stack>
          ) : null}
        </Stack>
      ) : null}
    </AppModal>
  );
}
