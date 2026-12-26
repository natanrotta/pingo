import { Button } from "@chakra-ui/react";
import { Notice } from "./Notice";

interface RetryNoticeProps {
  title: string;
  description: string;
  retryLabel: string;
  onRetry: () => void;
  disabled?: boolean;
}

/** A failed read that the user can repeat without leaving the page or form. */
export function RetryNotice({
  title,
  description,
  retryLabel,
  onRetry,
  disabled,
}: RetryNoticeProps) {
  return (
    <Notice
      tone="error"
      title={title}
      action={
        <Button
          disabled={disabled}
          type="button"
          size="sm"
          variant="outline"
          onClick={onRetry}
        >
          {retryLabel}
        </Button>
      }
    >
      {description}
    </Notice>
  );
}
