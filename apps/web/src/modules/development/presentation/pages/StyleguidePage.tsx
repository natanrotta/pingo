import { useGuideNavigation } from "../hooks/useGuideNavigation";
import { Box, Flex, VisuallyHidden } from "@chakra-ui/react";
import { Navigate, useLocation, useNavigate } from "react-router-dom";
import {
  DrawerCloseTrigger,
  DrawerContent,
  DrawerRoot,
  DrawerTitle,
} from "@/components/ui/drawer";
import { groups } from "@/shared/components/catalog/entry";
import { firstPage, pages, catalog } from "../hooks/useCatalog";
import { Button, Stack } from "@chakra-ui/react";
import { FiGrid } from "@/shared/components/icons";
import { PageHeader } from "@/shared/components/ui/PageHeader";
import { StyleguideSection } from "../components/styleguide/StyleguideSection";
import { useGuideText } from "../hooks/useGuideText";
import { ComponentDoc } from "../components/styleguide/ComponentDoc";
import { CatalogNav } from "../components/styleguide/CatalogNav";
import { StyleguideTopbar } from "../components/styleguide/StyleguideTopbar";

export function StyleguidePage() {
  const pathname = useLocation().pathname.replace(/\/+$/, "");
  const t = useGuideText();
  const { desktop, open, setOpen, input, main, onSelect } =
    useGuideNavigation(pathname);
  const index = pages.findIndex((page) => page.to === pathname);
  const entry = pages[index];
  if (!entry) return <Navigate to={firstPage} replace />;
  const sidebar = (
    <CatalogNav inputRef={input} active={pathname} onSelect={onSelect} />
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
          group={groups[entry.group]}
          onMenu={() => setOpen(true)}
        />
        <Box
          as="main"
          aria-label="Documentação do componente"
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
            <ComponentDoc entry={entry} />
          </Box>
        </Box>
      </Flex>
    </Flex>
  );
}

export function StyleguideGallery() {
  const navigate = useNavigate();
  return (
    <Stack gap={6} pb={10}>
      <Box>
        <PageHeader
          icon={FiGrid}
          title="Styleguide"
          description="Componentes e fundamentos do Pingo."
          actions={
            <Button size="sm" onClick={() => navigate(firstPage)}>
              Explorar catálogo
            </Button>
          }
        />
      </Box>
      {catalog.map((entry) => (
        <StyleguideSection
          key={entry.id}
          id={entry.id === "table" ? "components" : entry.id}
          title={entry.title}
          to={entry.to}
        >
          <entry.Preview />
        </StyleguideSection>
      ))}
    </Stack>
  );
}
