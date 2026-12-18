import { useRetryBlocked } from "@/shared/hooks/useRetryBlocked";
import { memo, useEffect, useRef } from "react";
import { Button, Flex, Spinner } from "@chakra-ui/react";
import { useTranslation } from "react-i18next";

interface LoadMoreFooterProps {
  isLoading: boolean;
  failed: boolean;
  retryAt?: number;
  onLoadMore: () => void;
}

/**
 * The end of a list that has more: it asks for the next page as it comes into
 * view, and keeps a button for whoever gets there by keyboard or without the
 * observer.
 */
export const LoadMoreFooter = memo(function LoadMoreFooter({
  isLoading,
  failed,
  retryAt = 0,
  onLoadMore,
}: LoadMoreFooterProps) {
  const { t } = useTranslation("common");
  const blocked = useRetryBlocked(failed ? retryAt : 0);
  const ref = useRef<HTMLDivElement>(null);
  const load = useRef(onLoadMore);
  useEffect(() => {
    load.current = onLoadMore;
  }, [onLoadMore]);

  // Observed again after each page: a sentinel still in view after a load
  // asks for the next one.
  useEffect(() => {
    const element = ref.current;
    if (
      failed ||
      isLoading ||
      !element ||
      typeof IntersectionObserver === "undefined"
    ) {
      return;
    }
    let root = element.parentElement;
    while (root && !/auto|scroll/.test(getComputedStyle(root).overflowY)) {
      root = root.parentElement;
    }
    let active = true;
    const observer = new IntersectionObserver(
      (entries) => {
        if (active && entries.some((entry) => entry.isIntersecting)) {
          active = false;
          observer.disconnect();
          load.current();
        }
      },
      { root, rootMargin: "200px" },
    );
    observer.observe(element);
    return () => {
      active = false;
      observer.disconnect();
    };
  }, [isLoading, failed]);

  return (
    <Flex ref={ref} justify="center" py="3" data-cy="contacts-load-more">
      {isLoading ? (
        <Spinner
          size="sm"
          color="text.muted"
          aria-label={t("searchSelect.loading")}
        />
      ) : (
        <Button
          disabled={blocked}
          type="button"
          size="xs"
          variant="ghost"
          onClick={onLoadMore}
        >
          {failed ? t("actions.retry") : t("searchSelect.loadMore")}
        </Button>
      )}
    </Flex>
  );
});
