import type { PropsWithChildren } from "react";
import { Flex } from "@chakra-ui/react";
import { AppRail } from "@/shared/components/layout/AppRail";
import { MobileBottomNav } from "@/shared/components/layout/MobileBottomNav";
import { ShellFrame } from "@/shared/components/layout/ShellFrame";
import type { NavigationCounts } from "@/shared/components/layout/navigation";
import { PAGE_GUTTER_TOP, PAGE_GUTTER_X } from "@/shared/constants/layout";

interface AppShellProps extends PropsWithChildren {
  /** A chat of the account has a message not read: the dot on Conversas. */
  hasUnread?: boolean;
  /** What waits for the user behind an item: the count on it. */
  counts?: NavigationCounts;
}

const NO_COUNTS: NavigationCounts = {};

export function AppShell({
  children,
  hasUnread = false,
  counts = NO_COUNTS,
}: AppShellProps) {
  return (
    <ShellFrame
      rail={<AppRail hasUnread={hasUnread} counts={counts} />}
      bottomNav={<MobileBottomNav hasUnread={hasUnread} counts={counts} />}
    >
      {/* At least the height of `main` and taller with the page: a page that
          grows into the space left (the inbox) fills the panel exactly. */}
      <Flex
        direction="column"
        flex="1 0 auto"
        px={PAGE_GUTTER_X}
        pt={PAGE_GUTTER_TOP}
        pb={6}
      >
        {children}
      </Flex>
    </ShellFrame>
  );
}
