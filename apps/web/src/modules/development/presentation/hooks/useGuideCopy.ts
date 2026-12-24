import { useClipboard } from "@chakra-ui/react";
import { FiCheck, FiCopy } from "@/shared/components/icons";
import { useGuideText } from "./useGuideText";

export function useGuideCopy(value: string) {
  const t = useGuideText();
  const { copy, copied } = useClipboard({ value });
  return {
    copy,
    label: t(copied ? "copied" : "copy"),
    icon: copied ? FiCheck : FiCopy,
  };
}
