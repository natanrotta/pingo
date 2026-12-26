import { useEffect, useRef, useState, type ReactNode } from "react";
import {
  Box,
  Button,
  chakra,
  Flex,
  Icon,
  IconButton,
  Text,
} from "@chakra-ui/react";
import { useTranslation } from "react-i18next";
import {
  DEVICE_TYPES,
  INBOX_ASSIGNEE_TYPES,
  type DeviceType,
} from "@pingo/shared-types";
import {
  PopoverContent,
  PopoverRoot,
  PopoverTitle,
  PopoverTrigger,
} from "@/components/ui/popover";
import {
  FiArrowLeft,
  FiCalendar,
  FiCheck,
  FiChevronRight,
  FiFilter,
  FiGrid,
  FiSmartphone,
  FiUserRound,
  FiX,
  type IconType,
} from "@/shared/components/icons";
import { AssigneeAvatar } from "@/shared/components/ui/AssigneeAvatar";
import { DayRangeCalendar } from "@/shared/components/ui/DayRangeCalendar";
import { DeviceTypeIcon } from "@/shared/components/ui/DeviceTypeIcon";
import { StatusDot, type StatusTone } from "@/shared/components/ui/StatusBadge";
import { assigneeKey, type useInboxFilters } from "../hooks/useInboxFilters";
import type { useInboxAssignees } from "../hooks/useInboxAssignees";

type Section = "assignee" | "period" | "channel" | "device";

interface InboxFilterMenuProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  filters: ReturnType<typeof useInboxFilters>;
  activeCount: number;
  periodLabel: string | null;
  owners: ReturnType<typeof useInboxAssignees>;
  devices: readonly { id: string; name: string; type: DeviceType }[];
}

function Choice({
  selected,
  onClick,
  icon,
  children,
}: {
  selected: boolean;
  onClick: () => void;
  icon?: ReactNode;
  children: string;
}) {
  return (
    <Button
      size="sm"
      variant="ghost"
      w="full"
      minH="9"
      justifyContent="start"
      aria-pressed={selected}
      onClick={onClick}
      gap="2.5"
      fontWeight="normal"
      bg={selected ? "bg.brand.subtle" : undefined}
      color={selected ? "text.brand" : "text.primary"}
    >
      {icon && (
        <chakra.span display="inline-flex" aria-hidden>
          {icon}
        </chakra.span>
      )}
      <chakra.span truncate>{children}</chakra.span>
      {selected && (
        <Icon boxSize="4" ms="auto" aria-hidden>
          <FiCheck />
        </Icon>
      )}
    </Button>
  );
}

function StatusChoice({
  selected,
  tone,
  onClick,
  children,
}: {
  selected: boolean;
  tone: StatusTone;
  onClick: () => void;
  children: string;
}) {
  return (
    <Button
      variant="outline"
      flex="1"
      minW="0"
      minH="9"
      h="auto"
      py="2"
      px="1.5"
      gap="1.5"
      whiteSpace="normal"
      fontSize="xs"
      aria-pressed={selected}
      onClick={onClick}
      borderColor={selected ? "border.brand" : undefined}
      bg={selected ? "bg.brand.subtle" : undefined}
      color={selected ? "text.brand" : "text.primary"}
    >
      <StatusDot tone={tone} />
      {children}
    </Button>
  );
}

/** Each long list or calendar gets the whole body, even on a short screen.
 * Selections take effect immediately. The header stays in reach. */
export function InboxFilterMenu({
  open,
  onOpenChange,
  filters,
  activeCount,
  owners,
  periodLabel,
  devices,
}: InboxFilterMenuProps) {
  const { t } = useTranslation("conversations");
  const { t: tc } = useTranslation("common");
  const [section, setSection] = useState<Section | null>(null);
  const { filter, days, period, setReply, setWindow, setAssignee, setPeriod } =
    filters;
  const { reply, window, channel, deviceIds } = filter;
  const body = useRef<HTMLDivElement>(null);
  // Replacing the section removes the focused control. Keep keyboard
  // navigation in the panel and return to the row that opened the section.
  const previous = useRef<Section | null>(null);
  useEffect(() => {
    if (open && section !== previous.current) {
      const selector = section
        ? "button"
        : `[data-section="${previous.current}"]`;
      body.current?.querySelector<HTMLButtonElement>(selector)?.focus();
    }
    previous.current = section;
  }, [open, section]);
  const labels = {
    assignee: tc("assignee.label"),
    period: t("filters.period"),
    channel: t("filters.channel"),
    device: t("filters.device"),
  };
  const changeOpen = (next: boolean) => {
    if (!next) setSection(null);
    onOpenChange(next);
  };
  const back = () => setSection(null);
  const row = (
    key: Section,
    Glyph: IconType,
    value: string | null,
    fallback: string,
  ) => (
    <Button
      variant="ghost"
      size="sm"
      minH="10"
      w="full"
      gap="2"
      px="2"
      justifyContent="start"
      data-section={key}
      onClick={() => setSection(key)}
    >
      <Icon boxSize="4" color="text.muted" aria-hidden>
        <Glyph />
      </Icon>
      {labels[key]}
      <chakra.span
        ms="auto"
        truncate
        fontWeight="normal"
        color={value ? "text.brand" : "text.muted"}
      >
        {value ?? fallback}
      </chakra.span>
      <Icon boxSize="4" color="text.muted" aria-hidden>
        <FiChevronRight />
      </Icon>
    </Button>
  );

  const renderSection = () => {
    switch (section) {
      case "period":
        return (
          <>
            <Flex
              gap="1"
              display="grid"
              gridTemplateColumns="repeat(2, minmax(0, 1fr))"
              mb="2"
            >
              {([null, "today", "7d", "30d"] as const).map((value) => (
                <Button
                  key={value ?? "any"}
                  size="xs"
                  variant="outline"
                  bg={period === value ? "bg.brand.subtle" : undefined}
                  color={period === value ? "text.brand" : undefined}
                  borderColor={period === value ? "border.brand" : undefined}
                  aria-pressed={period === value}
                  onClick={() => {
                    setPeriod(value);
                    back();
                  }}
                >
                  {value ? t(`period.${value}`) : t("period.anyDate")}
                </Button>
              ))}
            </Flex>
            <Text fontSize="xs" color="text.secondary" px="2" mb="1">
              {t("filters.dateHint")}
            </Text>
            <DayRangeCalendar
              from={days.from}
              to={days.to}
              onChange={(from, to) => {
                if (!from && !to) setPeriod(null);
                else filters.setDays(from, to);
              }}
              ariaLabel={t("period.fields")}
              dataCy="inbox-period-calendar"
            />
          </>
        );
      case "channel":
        return (
          <>
            <Choice
              selected={!channel}
              onClick={() => {
                filters.setChannel(null);
                back();
              }}
            >
              {t("filters.allChannels")}
            </Choice>
            {DEVICE_TYPES.map((type) => (
              <Choice
                key={type}
                selected={channel === type}
                icon={<DeviceTypeIcon type={type} />}
                onClick={() => {
                  filters.setChannel(type);
                  back();
                }}
              >
                {tc(`deviceType.${type}`)}
              </Choice>
            ))}
          </>
        );
      case "device":
        return devices.map((device) => (
          <Choice
            key={device.id}
            selected={deviceIds.includes(device.id)}
            icon={<DeviceTypeIcon type={device.type} />}
            onClick={() => filters.toggleDevice(device.id)}
          >
            {device.name}
          </Choice>
        ));
      case "assignee": {
        return (
          <>
            <Choice
              selected={!owners.key}
              onClick={() => {
                setAssignee();
                back();
              }}
            >
              {t("filters.allOwners")}
            </Choice>
            <Choice
              selected={owners.key === "none"}
              icon={<AssigneeAvatar assignee={null} size={20} />}
              onClick={() => {
                setAssignee("none");
                back();
              }}
            >
              {tc("assignee.nobody")}
            </Choice>
            <Box px="2" my="3">
              <Text fontSize="xs" color="text.muted" mb="1.5">
                {t("filters.ownerType.label")}
              </Text>
              <Flex
                gap="1.5"
                role="group"
                aria-label={t("filters.ownerType.label")}
              >
                {INBOX_ASSIGNEE_TYPES.map((type) => {
                  const selected = type === owners.key;
                  return (
                    <Button
                      key={type}
                      size="sm"
                      variant="outline"
                      flex="1"
                      minW={0}
                      px="1"
                      aria-pressed={selected}
                      borderColor={selected ? "border.brand" : undefined}
                      bg={selected ? "bg.brand.subtle" : undefined}
                      color={selected ? "text.brand" : undefined}
                      onClick={() => setAssignee(selected ? undefined : type)}
                    >
                      {t(`filters.ownerType.${type}`)}
                    </Button>
                  );
                })}
              </Flex>
            </Box>
            {owners.options.length > 0 && (
              <Text fontSize="xs" color="text.muted" px="2" mb="1">
                {t("filters.ownerType.byName")}
              </Text>
            )}
            {owners.options.map(({ value, avatar, name }) => (
              <Choice
                key={assigneeKey(value)}
                selected={assigneeKey(value) === owners.key}
                icon={<AssigneeAvatar assignee={avatar} size={20} />}
                onClick={() => {
                  setAssignee(value);
                  back();
                }}
              >
                {name}
              </Choice>
            ))}
            {owners.isLoading && (
              <Text p="2" fontSize="sm">
                {tc("searchSelect.loading")}
              </Text>
            )}
            {owners.isError && (
              <Button variant="ghost" onClick={() => void owners.refetch()}>
                {tc("actions.retry")}
              </Button>
            )}
          </>
        );
      }
      default:
        return (
          <>
            <Box
              px="2"
              pt="1"
              pb="4"
              borderBottomWidth="1px"
              borderColor="border.subtle"
              mb="1"
            >
              <Text fontSize="sm" fontWeight="medium" mb="2">
                {t("filters.reply")}
              </Text>
              <Flex gap="2">
                <StatusChoice
                  tone="warning"
                  selected={reply === "waiting"}
                  onClick={() =>
                    setReply(reply === "waiting" ? undefined : "waiting")
                  }
                >
                  {t("filters.waiting")}
                </StatusChoice>
                <StatusChoice
                  tone="info"
                  selected={reply === "sent"}
                  onClick={() =>
                    setReply(reply === "sent" ? undefined : "sent")
                  }
                >
                  {t("filters.sent")}
                </StatusChoice>
              </Flex>
              <Text fontSize="sm" fontWeight="medium" mt="4" mb="2">
                {t("filters.window")}
              </Text>
              <Flex gap="2">
                <StatusChoice
                  tone="success"
                  selected={window === "open"}
                  onClick={() =>
                    setWindow(window === "open" ? undefined : "open")
                  }
                >
                  {t("filters.inside")}
                </StatusChoice>
                <StatusChoice
                  tone="error"
                  selected={window === "closed"}
                  onClick={() =>
                    setWindow(window === "closed" ? undefined : "closed")
                  }
                >
                  {t("filters.outside")}
                </StatusChoice>
              </Flex>
            </Box>
            {row("assignee", FiUserRound, owners.name, t("filters.allOwners"))}
            {row("period", FiCalendar, periodLabel, t("period.anyDate"))}
            {row(
              "channel",
              FiGrid,
              channel && tc(`deviceType.${channel}`),
              t("filters.allChannels"),
            )}
            {devices.length > 0 &&
              row(
                "device",
                FiSmartphone,
                deviceIds.length > 1
                  ? t("filters.deviceCount", { count: deviceIds.length })
                  : (devices.find((item) => item.id === deviceIds[0])?.name ??
                      null),
                t("filters.allDevices"),
              )}
          </>
        );
    }
  };

  return (
    <PopoverRoot
      open={open}
      onOpenChange={({ open }) => changeOpen(open)}
      lazyMount
      unmountOnExit
      positioning={{ placement: "bottom-end", gutter: 8 }}
    >
      <PopoverTrigger asChild>
        <IconButton
          variant="outline"
          size="sm"
          position="relative"
          aria-label={activeCount ? t("filters.openActive") : t("filters.open")}
          data-cy="inbox-filters"
          data-active={activeCount > 0 || undefined}
          color={activeCount ? "text.brand" : undefined}
          borderColor={activeCount ? "border.brand" : undefined}
        >
          <Icon boxSize={4}>
            <FiFilter />
          </Icon>
          {activeCount > 0 && (
            <Box
              as="span"
              aria-hidden
              position="absolute"
              top="-7px"
              right="-7px"
              boxSize="4"
              lineHeight="1"
              fontSize="2xs"
              borderRadius="full"
              bg="bg.brand.solid"
              color="text.onBrand"
              display="grid"
              placeItems="center"
            >
              {activeCount}
            </Box>
          )}
        </IconButton>
      </PopoverTrigger>
      <PopoverContent
        w="min(324px, calc(100vw - 24px))"
        maxH="min(540px, var(--available-height))"
        borderRadius="xl"
        overflow="hidden"
        data-cy="inbox-filter-panel"
      >
        <Flex align="center" px="3" py="2" gap="1" flexShrink={0}>
          {section && (
            <IconButton
              size="sm"
              variant="ghost"
              aria-label={tc("actions.back")}
              onClick={back}
            >
              <FiArrowLeft />
            </IconButton>
          )}
          <PopoverTitle
            flex="1"
            ps={section ? "0" : "1"}
            fontSize="md"
            fontWeight="semibold"
          >
            {section ? labels[section] : t("filters.open")}
          </PopoverTitle>
          <IconButton
            size="sm"
            variant="ghost"
            aria-label={tc("actions.close")}
            onClick={() => changeOpen(false)}
          >
            <FiX />
          </IconButton>
        </Flex>
        <Box
          ref={body}
          key={section ?? "main"}
          overflowY="auto"
          overscrollBehavior="contain"
          px="2"
          pb="2"
        >
          {renderSection()}
        </Box>
        <Flex
          align="center"
          justify="space-between"
          px="3"
          py="2.5"
          borderTopWidth="1px"
          borderColor="border.subtle"
          flexShrink={0}
        >
          <Button
            size="sm"
            variant="ghost"
            disabled={!filters.isFiltered}
            onClick={() => {
              filters.clear();
              back();
            }}
          >
            {t("filters.clear")}
          </Button>
          <Button size="sm" onClick={() => changeOpen(false)}>
            {t("filters.done")}
          </Button>
        </Flex>
      </PopoverContent>
    </PopoverRoot>
  );
}
