import { useCallback, useEffect, useRef } from "react";
import { Box, Flex, Icon, Text } from "@chakra-ui/react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import type { BulkOperationDTO } from "@pingo/shared-types";
import { httpClient } from "@/core/http/httpClient";
import { queryKeys } from "@/core/query/queryKeys";
import { useLiveEvents } from "@/shared/hooks/useLiveEvents";
import { useNotify } from "@/shared/hooks/useNotify";
import { FiClock, FiActivity } from "@/shared/components/icons";
import { ProgressBar } from "@/shared/components/ui/ProgressBar";

const key = queryKeys.bulkOperations;
const path = "/bulk-operations";

export function BulkProgress() {
  const client = useQueryClient();
  const { t } = useTranslation("contacts");
  const { showWarning, showSuccess } = useNotify();
  const shown = useRef(new Set<string>());
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const sync = useCallback(() => {
    // Coalesce bursts from fast writes without starving long-running imports.
    if (timer.current) return;
    timer.current = setTimeout(() => {
      timer.current = undefined;
      void client.invalidateQueries(
        { queryKey: key },
        { cancelRefetch: false },
      );
    }, 350);
  }, [client]);
  useEffect(() => () => clearTimeout(timer.current), []);
  useLiveEvents({
    onEvent: (event) => {
      if (event.type === "bulk.progress") sync();
    },
    onResync: sync,
  });
  const { data } = useQuery({
    queryKey: key,
    queryFn: ({ signal }) =>
      httpClient.get<never, BulkOperationDTO[]>(path, { signal }),
    refetchInterval: (q) => (q.state.data?.length ? 5000 : false),
    refetchOnWindowFocus: "always",
  });
  useEffect(() => {
    if (!data?.length) return;
    const notify = () => {
      if (document.visibilityState === "hidden") return;
      const finished = data.filter(
        (op) => op.finishedAt && !shown.current.has(op.id),
      );
      if (!finished.length) return;
      for (const op of finished) {
        shown.current.add(op.id);
        const message = t("queue." + op.action) + " · " + t("queue." + op.kind);
        if (op.failed)
          showWarning(
            message +
              " — " +
              t("queue.partial", { failed: op.failed, total: op.total }),
          );
        else
          showSuccess(message + " — " + t("queue.done", { total: op.total }));
        void httpClient
          .post(`${path}/${op.id}/seen`, {})
          .then(() => sync())
          .catch(() => {
            shown.current.delete(op.id);
          });
      }
      for (const queryKey of [
        queryKeys.contacts.all,
        queryKeys.tags.all,
        queryKeys.pipeline.all,
        queryKeys.customFields.all,
        queryKeys.conversations.allChats(),
      ]) {
        void client.invalidateQueries({ queryKey });
      }
    };
    notify();
    document.addEventListener("visibilitychange", notify);
    return () => document.removeEventListener("visibilitychange", notify);
  }, [data, client, t, showSuccess, showWarning, sync]);
  const pending = data?.filter((op) => !op.finishedAt) ?? [];
  const op = pending[0];
  if (!op) return null;
  const waiting = op.status === "queued" || op.status === "retrying";
  const title = t("queue." + op.action) + " · " + t("queue." + op.kind);
  return (
    <Box
      as="section"
      aria-label={title}
      w={{ base: "calc(100vw - 24px)", sm: "340px" }}
      bg="bg.surface"
      borderWidth="1px"
      borderColor="border.subtle"
      borderRadius="xl"
      boxShadow="shadow.toast"
      p={4}
      data-cy="bulk-progress"
    >
      <Flex align="center" gap={2} mb={3}>
        <Icon as={waiting ? FiClock : FiActivity} color="status.info.solid" />
        <Text fontWeight="semibold" fontSize="sm" flex={1}>
          {title}
        </Text>
        <Text fontSize="xs" color="fg.muted" fontVariantNumeric="tabular-nums">
          {op.processed} / {op.total}
        </Text>
      </Flex>
      <ProgressBar value={op.processed / op.total} ariaLabel={title} />
      <Flex
        mt={2}
        justify="space-between"
        fontSize="xs"
        color="fg.muted"
        role="status"
      >
        <Text>
          {t(
            waiting
              ? op.status === "retrying"
                ? "queue.retrying"
                : "queue.queued"
              : "queue.running",
            { attempt: op.attempts },
          )}
        </Text>
        {pending.length > 1 && (
          <Text>{t("queue.waiting", { total: pending.length - 1 })}</Text>
        )}
      </Flex>
    </Box>
  );
}
