import { useEffect, useRef } from "react";
import { Box, Button, Flex, Stack, useDisclosure } from "@chakra-ui/react";
import { Navigate, useParams } from "react-router-dom";
import { ROUTE_PATHS } from "@/app/router/RoutePaths";
import {
  PAGE_GUTTER_X_BLEED,
  PAGE_GUTTER_TOP_BLEED,
} from "@/shared/constants/layout";
import { FiGrid } from "@/shared/components/icons";
import { PageHeader } from "@/shared/components/ui/PageHeader";
import { AppDrawer } from "@/shared/components/ui/AppDrawer";
import { ColorModeToggle } from "@/shared/components/ui/ColorModeToggle";
import { groups } from "@/shared/components/catalog/entry";
import { CatalogNav } from "../components/styleguide/CatalogNav";
import { ComponentDoc } from "../components/styleguide/ComponentDoc";
import { StyleguideSection } from "../components/styleguide/StyleguideSection";
import { catalog } from "../hooks/useCatalog";

// Keep the original gallery and its visual-test landmarks at /dev/styleguide.
function Gallery({ onMenu }: { onMenu: () => void }) {
  return (
    <Stack gap={6} pb={10}>
      <Box>
        <PageHeader
          icon={FiGrid}
          title="Styleguide"
          description="Componentes e fundamentos do Pingo."
          actions={
            <Button size="sm" onClick={onMenu}>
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

export function StyleguidePage() {
  const path = (useParams()["*"] ?? "").replace(/\/+$/, "");
  const entry = catalog.find(
    (item) => item.to === `${ROUTE_PATHS.styleguide}/${path}`,
  );
  const drawer = useDisclosure();
  const main = useRef<HTMLElement>(null);
  useEffect(() => {
    if (main.current) {
      main.current.scrollTop = 0;
      main.current.focus({ preventScroll: true });
    }
  }, [path]);
  if (path && !entry) return <Navigate replace to={ROUTE_PATHS.styleguide} />;
  return (
    <>
      {entry ? (
        <Flex
          flexGrow={1}
          flexBasis="0px"
          minH="360px"
          mx={PAGE_GUTTER_X_BLEED}
          my={PAGE_GUTTER_TOP_BLEED}
          overflow="hidden"
          bg="bg.canvas"
          color="text.primary"
        >
          <Box
            display={{ base: "none", lg: "block" }}
            w="18rem"
            flexShrink={0}
            bg="bg.surface"
            borderRightWidth="1px"
            borderColor="border.subtle"
            p="5"
          >
            <CatalogNav active={entry.id} />
          </Box>
          <Box
            as="section"
            aria-label="Documentação do componente"
            ref={main}
            tabIndex={-1}
            outline="none"
            flex="1"
            minW={0}
            overflowY="auto"
          >
            <Stack maxW="84rem" mx="auto" p={{ base: "4", md: "8" }} gap="6">
              <Flex align="center" justify="space-between">
                <Button
                  display={{ lg: "none" }}
                  size="sm"
                  variant="outline"
                  onClick={drawer.onOpen}
                >
                  Catálogo
                </Button>
                <Box
                  display={{ base: "none", lg: "block" }}
                  color="text.muted"
                  textStyle="label"
                >
                  {groups[entry.group]}
                </Box>
                <ColorModeToggle />
              </Flex>
              <ComponentDoc key={path} entry={entry} />
            </Stack>
          </Box>
        </Flex>
      ) : (
        <Gallery onMenu={drawer.onOpen} />
      )}
      <AppDrawer
        isOpen={drawer.open}
        onClose={drawer.onClose}
        title="Catálogo de componentes"
      >
        <CatalogNav active={entry?.id} onSelect={drawer.onClose} />
      </AppDrawer>
    </>
  );
}
