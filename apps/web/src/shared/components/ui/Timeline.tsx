import { memo, useMemo, type ReactNode } from "react";
import { Box, chakra, Flex, Stack, Text } from "@chakra-ui/react";
import { useTranslation } from "react-i18next";
import { dayOf } from "@/shared/utils/dayRange";
import { formatLongDate, formatTime } from "@/shared/utils/date";

export interface TimelineItem {
  id: string;
  /** When it happened (ISO): its day heads its group, its time sits on it. */
  at: string;
  /** What happened, in a line or two. */
  content: ReactNode;
  /** Before the time on the line under the content ("Demo User"). */
  meta?: ReactNode;
  /** The disc on the line: an avatar (`markerSize` wide) or, if none, a dot. */
  marker?: ReactNode;
  /** The dot's color when there is no marker. */
  tone?: string;
  /** At the end of the item (a button). */
  aside?: ReactNode;
  /** Defaults to `timeline-item`. */
  dataCy?: string;
}

interface TimelineProps {
  items: TimelineItem[];
  /** The width of a marker, in px: the line runs through its middle. */
  markerSize?: number;
  dataCy?: string;
}

const DOT = 9;

/**
 * Events on a vertical line, grouped by day: the day heads its group
 * ("Hoje", "Ontem", "8 de dezembro de 2026"), each event shows its time. The
 * order is the caller's (newest first or oldest first).
 */
export const Timeline = memo(function Timeline({
  items,
  markerSize = 26,
  dataCy,
}: TimelineProps) {
  const { t } = useTranslation("common");
  const groups = useMemo(() => {
    const byDay: { day: string; items: TimelineItem[] }[] = [];
    for (const item of items) {
      const day = dayOf(new Date(item.at));
      const last = byDay[byDay.length - 1];
      if (last?.day === day) last.items.push(item);
      else byDay.push({ day, items: [item] });
    }
    return byDay;
  }, [items]);

  const today = dayOf(new Date());
  const yesterday = dayOf(new Date(Date.now() - 24 * 60 * 60 * 1000));
  const dayLabel = (day: string, at: string) =>
    day === today
      ? t("timeline.today")
      : day === yesterday
        ? t("timeline.yesterday")
        : formatLongDate(at);
  const half = markerSize / 2;

  return (
    <Stack gap="5" data-cy={dataCy}>
      {groups.map((group) => (
        <Box key={group.day}>
          <Text
            textStyle="overline"
            color="text.muted"
            mb="3"
            data-cy="timeline-day"
          >
            {dayLabel(group.day, group.items[0]!.at)}
          </Text>
          <chakra.ol listStyleType="none" m="0" p="0">
            {group.items.map((item, index) => {
              const isFirst = index === 0;
              const isLast = index === group.items.length - 1;
              return (
                <Flex
                  as="li"
                  key={item.id}
                  position="relative"
                  gap="3"
                  align="flex-start"
                  pb={isLast ? "0" : "4"}
                  data-cy={item.dataCy ?? "timeline-item"}
                >
                  {group.items.length > 1 ? (
                    <Box
                      aria-hidden
                      position="absolute"
                      left={`${half - 1}px`}
                      top={isFirst ? `${half}px` : "0"}
                      bottom={isLast ? `calc(100% - ${half}px)` : "0"}
                      w="2px"
                      borderRadius="full"
                      bg="border.default"
                    />
                  ) : null}
                  <Flex
                    position="relative"
                    flexShrink={0}
                    boxSize={`${markerSize}px`}
                    align="center"
                    justify="center"
                  >
                    {item.marker ?? (
                      <Box
                        aria-hidden
                        boxSize={`${DOT}px`}
                        borderRadius="full"
                        bg={item.tone ?? "border.strong"}
                        boxShadow="0 0 0 3px {colors.bg.surface}"
                      />
                    )}
                  </Flex>
                  <Stack gap="0.5" flex="1" minW={0} lineHeight="1.4" pt="0.5">
                    <Box fontSize="sm" color="text.primary">
                      {item.content}
                    </Box>
                    <Text fontSize="xs" color="text.muted">
                      {item.meta ? <>{item.meta} · </> : null}
                      <chakra.time dateTime={item.at} textStyle="numeric">
                        {formatTime(item.at)}
                      </chakra.time>
                    </Text>
                  </Stack>
                  {item.aside}
                </Flex>
              );
            })}
          </chakra.ol>
        </Box>
      ))}
    </Stack>
  );
});
