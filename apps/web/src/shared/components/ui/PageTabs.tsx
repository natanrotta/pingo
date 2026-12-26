import { memo, useRef, type ReactNode } from "react";
import { Box, chakra, Tabs, type TabsListProps } from "@chakra-ui/react";
import { useEnterOnChange, useSlidingIndicator } from "@/shared/lib/motion";

export interface PageTabItem {
  value: string;
  label: string;
  icon?: ReactNode;
  /** The gray count after the label (`.tab .n`). */
  count?: number;
  /** A small red dot: something in this tab needs attention (a failing webhook). */
  hasAlert?: boolean;
  /** The accessible text of the dot. */
  alertLabel?: string;
  disabled?: boolean;
}

interface PageTabsProps {
  items: PageTabItem[];
  value: string;
  onChange: (value: string) => void;
  /** The accessible name of the tab list. */
  ariaLabel: string;
  /** The panel of the selected tab. Omit it when the tabs only switch a route
   *  or a filter and the content lives elsewhere. */
  children?: ReactNode;
  /** Horizontal padding of the strip, to line it up with the page header (a
   *  responsive value too, like the page gutter). */
  px?: TabsListProps["px"];
  /** The tabs fill their container's height and the panel takes the rest
   *  under the strip (in a modal, so a panel can pin its footer). */
  isFill?: boolean;
}

/**
 * The tabs (`.tabs`): a 48px strip under the page header, gray labels, the
 * active one in ink at 600 over one underline that slides from tab to tab (a
 * soft pill sits behind a tab under the pointer). Chakra's Tabs give the roles
 * and the keyboard: arrows move, Home and End jump.
 */
export const PageTabs = memo(function PageTabs({
  items,
  value,
  onChange,
  ariaLabel,
  children,
  px = 6,
  isFill = false,
}: PageTabsProps) {
  const listRef = useRef<HTMLDivElement>(null);
  const underlineRef = useRef<HTMLDivElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  useSlidingIndicator(listRef, underlineRef, '[aria-selected="true"]', value);
  // A tab change moves only the panel: it rises in under the strip.
  useEnterOnChange(panelRef, value);

  return (
    <Tabs.Root
      value={value}
      onValueChange={(details) => onChange(details.value)}
      variant="line"
      activationMode="automatic"
      lazyMount
      unmountOnExit
      {...(isFill
        ? { display: "flex", flexDirection: "column", flex: "1", minH: "0" }
        : {})}
    >
      <Tabs.List
        ref={listRef}
        aria-label={ariaLabel}
        data-cy="page-tabs"
        position="relative"
        {...(items.some((item) => item.icon) ? { gap: 1 } : {})}
        h="12"
        px={px}
        overflowX="auto"
        scrollbarWidth="none"
        flexShrink={0}
      >
        <Box
          ref={underlineRef}
          aria-hidden
          data-cy="page-tabs-underline"
          position="absolute"
          top={0}
          left={0}
          h="full"
          pointerEvents="none"
          _after={{
            content: '""',
            position: "absolute",
            insetX: 0,
            bottom: 0,
            h: "2px",
            borderTopRadius: "2px",
            bg: "border.brand",
          }}
        />
        {items.map((item) => (
          <Tabs.Trigger
            key={item.value}
            value={item.value}
            disabled={item.disabled}
            {...(item.icon
              ? {
                  fontSize: "md",
                  px: { base: 1, md: 2.5 },
                  gap: { base: 1, md: 2 },
                }
              : {})}
            h="full"
            flexShrink={0}
          >
            {item.icon && (
              <chakra.span display="inline-flex" fontSize="lg" aria-hidden>
                {item.icon}
              </chakra.span>
            )}
            {item.label}
            {item.count !== undefined ? (
              <chakra.span
                fontSize="xs"
                fontWeight="400"
                color="text.muted"
                textStyle="numeric"
              >
                {item.count}
              </chakra.span>
            ) : null}
            {item.hasAlert ? (
              <Box
                as="span"
                role="img"
                aria-label={item.alertLabel}
                w="6px"
                h="6px"
                borderRadius="full"
                bg="status.error.fg"
              />
            ) : null}
          </Tabs.Trigger>
        ))}
      </Tabs.List>
      {children !== undefined
        ? items.map((item) => (
            <Tabs.Content
              key={item.value}
              ref={item.value === value ? panelRef : undefined}
              value={item.value}
              p={0}
              {...(isFill
                ? {
                    flex: "1",
                    minH: "0",
                    display: "flex",
                    flexDirection: "column",
                  }
                : {})}
            >
              {item.value === value ? children : null}
            </Tabs.Content>
          ))
        : null}
    </Tabs.Root>
  );
});
