import { Button } from "@chakra-ui/react";
import { useTranslation } from "react-i18next";

interface LoadMoreButtonProps {
  onLoadMore: () => void;
  failed: boolean;
  disabled?: boolean;
  loading?: boolean;
  label?: string;
  variant?: "outline" | "ghost";
}

/** Manual pagination and recovery for lists where a sentinel is not appropriate. */
export function LoadMoreButton({
  onLoadMore,
  failed,
  disabled,
  loading,
  label,
  variant = "outline",
}: LoadMoreButtonProps) {
  const { t } = useTranslation("common");
  return (
    <Button
      disabled={disabled}
      type="button"
      size="xs"
      variant={variant}
      loading={loading}
      onClick={onLoadMore}
    >
      {failed ? t("actions.retry") : (label ?? t("searchSelect.loadMore"))}
    </Button>
  );
}
