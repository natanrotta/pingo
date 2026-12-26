import { useState } from "react";
import {
  Box,
  Button,
  Flex,
  Input,
  SimpleGrid,
  Stack,
  Text,
} from "@chakra-ui/react";
import { useTranslation } from "react-i18next";
import type {
  EventOperationsFilter,
  EventOperationRow,
} from "@pingo/shared-types";
import { Panel } from "@/shared/components/ui/Panel";
import { Notice } from "@/shared/components/ui/Notice";
import { StatusBadge } from "@/shared/components/ui/StatusBadge";
import { useEventOperations } from "@/modules/webhooks/application/query/useAccountWebhooks";

const views = [
  "queue",
  "history",
  "events",
  "works",
  "inbox",
  "changes",
] as const;
const stats = [
  "pending",
  "ready",
  "sending",
  "retry",
  "blocked",
  "overdue",
  "suspended",
  "scheduled",
  "unpublished",
  "deviceLag",
  "overdueBatches",
  "awaitingConfirmation",
  "accepted24h",
  "confirmed24h",
  "failed24h",
  "interrupted24h",
  "quarantined24h",
  "waitingInput",
  "inboxFailures24h",
] as const;
const tone = (state: string) =>
  ["applied", "accepted", "confirmed", "done", "routed"].includes(state)
    ? "success"
    : [
          "failed",
          "expired",
          "interrupted",
          "overdue",
          "quarantined",
          "no_answer",
        ].includes(state)
      ? "error"
      : ["waiting", "leased", "retry", "blocked", "suspended", "held"].includes(
            state,
          )
        ? "warning"
        : "neutral";

export function EventOperationsPanel({ account }: { account: string }) {
  const { t } = useTranslation("webhooks");
  const [open, setOpen] = useState(false);
  return (
    <Panel
      mt="4"
      title={t("ops.title")}
      description={t("ops.description")}
      actions={
        <Button
          size="sm"
          variant="outline"
          aria-expanded={open}
          onClick={() => setOpen(!open)}
        >
          {t(open ? "ops.hide" : "ops.open")}
        </Button>
      }
    >
      {open ? <Monitor account={account} /> : null}
    </Panel>
  );
}

function Monitor({ account }: { account: string }) {
  const { t, i18n } = useTranslation("webhooks");
  const [view, setView] = useState<EventOperationsFilter["view"]>("queue");
  const [filters, setFilters] = useState<Omit<EventOperationsFilter, "view">>(
    {},
  );
  const [search, setSearch] = useState("");
  const [eventId, setEventId] = useState("");
  const [pages, setPages] = useState<{ before: string; beforeId: string }[]>(
    [],
  );
  const query = useEventOperations(account, {
    view,
    ...(eventId && { eventId }),
    ...filters,
    ...pages[pages.length - 1],
  });
  const data = query.data;
  const date = (value: string) => new Date(value).toLocaleString(i18n.language);
  const last = data?.items[data.items.length - 1];
  const show = (next: EventOperationsFilter["view"], id = eventId) => {
    setFilters({});
    setView(next);
    setSearch(id);
    setEventId(id);
    setPages([]);
  };
  return (
    <Stack p="4" gap="4">
      <Flex gap="2" wrap="wrap" align="center">
        {views.map((key) => (
          <Button
            size="sm"
            key={key}
            aria-pressed={key === view}
            variant={view === key ? "solid" : "outline"}
            onClick={() => show(key)}
          >
            {t(`ops.${key}`)}
          </Button>
        ))}
        <Button
          size="sm"
          variant="ghost"
          ms="auto"
          loading={query.isFetching}
          onClick={() => void query.refetch()}
        >
          {t("ops.refresh")}
        </Button>
      </Flex>
      <form
        key={view + JSON.stringify(filters)}
        onSubmit={(e) => {
          e.preventDefault();
          show(view, search.trim());
          const form = new FormData(e.currentTarget);
          const value = (name: string) => String(form.get(name) ?? "").trim();
          setFilters({
            ...(value("destinationId") && {
              destinationId: value("destinationId"),
            }),
            ...(value("eventType") && { eventType: value("eventType") }),
            ...(value("state") && { state: value("state") }),
            ...(value("httpCode") && { httpCode: Number(value("httpCode")) }),
          });
        }}
      >
        <Flex gap="2" wrap="wrap">
          <Input
            size="sm"
            flex="1"
            minW="36"
            maxLength={256}
            aria-label={t("ops.search")}
            placeholder={t("ops.search")}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          {(["destinationId", "state", "eventType", "httpCode"] as const).map(
            (name) =>
              (name === "httpCode" && !["queue", "history"].includes(view)) ||
              (name === "eventType" &&
                ["history", "works"].includes(view)) ? null : (
                <Input
                  key={name}
                  name={name}
                  size="sm"
                  flex="1"
                  minW="32"
                  type={name === "httpCode" ? "number" : "text"}
                  min={100}
                  max={599}
                  maxLength={
                    name === "state" ? 48 : name === "eventType" ? 128 : 256
                  }
                  placeholder={t(`ops.${name}`)}
                  aria-label={t(`ops.${name}`)}
                  defaultValue={filters[name] ?? ""}
                />
              ),
          )}
          <Button size="sm" type="submit" variant="outline">
            {t("ops.apply")}
          </Button>
          {eventId || Object.keys(filters).length ? (
            <Button size="sm" variant="ghost" onClick={() => show(view, "")}>
              {t("ops.clear")}
            </Button>
          ) : null}
        </Flex>
      </form>
      {query.isError ? (
        <Notice tone="error" title={t("ops.error")}>
          {t("ops.refresh")}
        </Notice>
      ) : null}
      {query.isPending ? <Text role="status">{t("ops.loading")}</Text> : null}
      {data ? (
        <>
          <Text fontSize="xs" color="text.muted">
            {t("ops.snapshot", { date: date(data.observedAt) })}{" "}
            {data.oldestPendingAt
              ? t("ops.oldest", { date: date(data.oldestPendingAt) })
              : null}
          </Text>
          <SimpleGrid minChildWidth="132px" gap="3">
            {stats.map((key) => (
              <Box key={key}>
                <Text
                  fontSize="lg"
                  fontWeight="semibold"
                  fontVariantNumeric="tabular-nums"
                >
                  {data.counts[key]}
                </Text>
                <Text fontSize="xs" color="text.muted">
                  {t(`ops.stats.${key}`)}
                </Text>
              </Box>
            ))}
          </SimpleGrid>
          <Text fontSize="sm" fontWeight="medium">
            {t(`ops.about.${view}`)}
          </Text>
          {data.items.length === 0 ? (
            <Text fontSize="sm" color="text.muted">
              {t("ops.empty")}
            </Text>
          ) : null}
          <Box as="ul" listStyleType="none">
            {data.items.map((row) => (
              <Operation
                key={row.id}
                row={row}
                date={date}
                onTrace={() => show("history", row.eventId)}
                trace={!["history", "inbox", "changes"].includes(view)}
                changes={view === "changes"}
              />
            ))}
          </Box>
          <Flex justify="space-between">
            <Button
              size="sm"
              variant="outline"
              disabled={!pages.length}
              onClick={() => setPages(pages.slice(0, -1))}
            >
              {t("ops.previous")}
            </Button>
            <Button
              size="sm"
              variant="outline"
              disabled={!last || !data.hasMore}
              onClick={() =>
                last &&
                setPages([...pages, { before: last.at, beforeId: last.id }])
              }
            >
              {t("ops.next")}
            </Button>
          </Flex>
        </>
      ) : null}
    </Stack>
  );
}

function Operation({
  row,
  date,
  onTrace,
  trace,
  changes,
}: {
  row: EventOperationRow;
  date: (v: string) => string;
  onTrace: () => void;
  trace: boolean;
  changes: boolean;
}) {
  const { t } = useTranslation("webhooks");
  const state = row.error === "outcome_unknown" ? "unknown" : row.state;
  return (
    <Stack
      as="li"
      borderTopWidth="1px"
      borderColor="border.subtle"
      py="3"
      gap="1"
      fontSize="xs"
      overflowWrap="anywhere"
    >
      <Flex gap="2" wrap="wrap" align="center">
        <StatusBadge
          status={tone(state)}
          label={t(`ops.states.${state}`, {
            defaultValue: t("ops.states.unknown"),
          })}
        />
        <Text fontWeight="semibold">
          {row.eventType ??
            t(`ops.targets.${row.destination}`, {
              defaultValue: row.destination,
            })}
        </Text>
        <Text>{date(row.at)}</Text>
        {row.attempt !== null ? (
          <Text>
            {t("ops.attempt", {
              cycle: row.cycle ?? "—",
              attempt: row.attempt,
            })}
          </Text>
        ) : null}
        {row.httpCode ? <Text>HTTP {row.httpCode}</Text> : null}
        {row.error ? <Text color="status.error.fg">{row.error}</Text> : null}
        {trace ? (
          <Button size="xs" variant="ghost" ms="auto" onClick={onTrace}>
            {t("ops.trace")}
          </Button>
        ) : null}
      </Flex>
      <Text>
        {changes ? (
          t("ops.revision", {
            id: row.id.replace(/^0+/, ""),
            operator: row.eventId,
          })
        ) : (
          <>
            {t("ops.event")} {row.eventId}
          </>
        )}
      </Text>
      <Text color="text.muted">
        {t(`ops.targets.${row.destination}`, { defaultValue: row.destination })}{" "}
        {row.destinationId}{" "}
        {row.deliveryId ? t("ops.delivery", { id: row.deliveryId }) : null}
      </Text>
      {row.blockedBy ? (
        <Text>{t("ops.blocker", { id: row.blockedBy })}</Text>
      ) : null}
      <Flex gap="3" wrap="wrap">
        {row.nextAt ? (
          <Text>{t("ops.due", { date: date(row.nextAt) })}</Text>
        ) : null}
        {row.finishedAt ? (
          <Text>{t("ops.end", { date: date(row.finishedAt) })}</Text>
        ) : null}
        {row.confirmedAt ? (
          <Text>{t("ops.confirmed", { date: date(row.confirmedAt) })}</Text>
        ) : null}
      </Flex>
    </Stack>
  );
}
