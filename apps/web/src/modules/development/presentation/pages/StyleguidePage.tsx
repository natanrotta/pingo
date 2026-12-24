import { useGuideNavigation } from "../hooks/useGuideNavigation";
import { Box, Flex, VisuallyHidden } from "@chakra-ui/react";
import { Navigate, useLocation, useParams } from "react-router-dom";
import {
  DrawerCloseTrigger,
  DrawerContent,
  DrawerRoot,
  DrawerTitle,
} from "@/components/ui/drawer";
import {
  FOUNDATIONS,
  FOUNDATION_GROUP,
  FOUNDATION_GROUP_LABEL,
  GROUP_LABELS,
} from "../../domain/entities/StyleguideNav";
import { findCatalogEntry, firstPage, pages } from "../hooks/useCatalog";
import { useGuideText } from "../hooks/useGuideText";
import { ComponentDoc } from "../components/ComponentDoc";
import { FoundationDoc } from "../components/FoundationDoc";
import { StyleguideSidebar } from "../components/StyleguideSidebar";
import { StyleguideTopbar } from "../components/StyleguideTopbar";

export function StyleguidePage() {
  const { group, item } = useParams();
  const pathname = useLocation().pathname.replace(/\/+$/, "");
  const t = useGuideText();
  const { desktop, open, setOpen, input, main, onSelect } =
    useGuideNavigation(pathname);
  const foundation =
    group === FOUNDATION_GROUP && FOUNDATIONS.find((page) => page.id === item);
  const entry = findCatalogEntry(item);
  const index = pages.findIndex((page) => page.to === pathname);

  if (index < 0 || (!foundation && !entry))
    return <Navigate to={firstPage} replace />;
  const sidebar = (
    <StyleguideSidebar inputRef={input} active={pathname} onSelect={onSelect} />
  );
  return (
    <Flex h="100dvh" bg="bg.surface" color="text.primary">
      {desktop ? (
        <Box
          w="17rem"
          flexShrink={0}
          borderRightWidth="1px"
          borderColor="border.default"
        >
          {sidebar}
        </Box>
      ) : (
        <DrawerRoot
          placement="start"
          open={open}
          onOpenChange={(details) => setOpen(details.open)}
          initialFocusEl={() => input.current}
          lazyMount
          unmountOnExit
        >
          <DrawerContent maxW="min(21rem, 90vw)">
            <VisuallyHidden>
              <DrawerTitle>{t("library")}</DrawerTitle>
            </VisuallyHidden>
            <DrawerCloseTrigger />
            {sidebar}
          </DrawerContent>
        </DrawerRoot>
      )}
      <Flex flex={1} minW={0} direction="column">
        <StyleguideTopbar
          index={index}
          group={entry ? GROUP_LABELS[entry.group] : FOUNDATION_GROUP_LABEL}
          onMenu={() => setOpen(true)}
        />
        <Box
          as="main"
          ref={main}
          tabIndex={-1}
          outline="none"
          flex={1}
          overflowY="auto"
        >
          <Box
            maxW="84rem"
            mx="auto"
            px={{ base: 4, md: 8, xl: 12 }}
            pt={{ base: 6, md: 9 }}
            pb={12}
            key={pathname}
          >
            {foundation && <FoundationDoc id={foundation.id} />}
            {entry && <ComponentDoc entry={entry} />}
          </Box>
        </Box>
      </Flex>
    </Flex>
  );
}
