import { useState } from "react";
import { Box, Link, Stack, Text } from "@chakra-ui/react";
import { Link as RouterLink } from "react-router-dom";
import { ROUTE_PATHS } from "@/app/router/RoutePaths";
import { FilterBar } from "@/shared/components/ui/FilterBar";
import { useCatalog } from "../../hooks/useCatalog";

interface CatalogNavProps {
  active?: string;
  onSelect?: () => void;
}

export function CatalogNav({ active, onSelect }: CatalogNavProps) {
  const [search, setSearch] = useState("");
  const sections = useCatalog(search);
  return (
    <Stack as="nav" aria-label="Catálogo" gap="4" h="full">
      <Link asChild fontWeight="600" color="text.primary">
        <RouterLink to={ROUTE_PATHS.styleguide} onClick={onSelect}>
          Visão geral
        </RouterLink>
      </Link>
      <Box flexShrink={0}>
        <FilterBar
          searchValue={search}
          onSearchChange={setSearch}
          searchPlaceholder="Buscar componente"
        />
      </Box>
      <Stack gap="5" overflowY="auto" pb="4" minH={0}>
        {!sections.length && (
          <Text role="status" color="text.muted">
            Nenhum componente encontrado.
          </Text>
        )}
        {sections.map(({ label, items }) => (
          <Box key={label}>
            <Text
              textStyle="caption"
              fontWeight="600"
              color="text.muted"
              px="3"
              mb="1"
            >
              {label}
            </Text>
            {items.map((item) => (
              <Link
                asChild
                key={item.id}
                display="block"
                fontSize="sm"
                px="3"
                py="2"
                borderRadius="md"
                bg={active === item.id ? "bg.brand.subtle" : undefined}
                color={active === item.id ? "text.brand" : "text.primary"}
                _hover={{ bg: "bg.hover" }}
              >
                <RouterLink
                  to={item.to}
                  onClick={onSelect}
                  aria-current={active === item.id ? "page" : undefined}
                >
                  {item.title}
                </RouterLink>
              </Link>
            ))}
          </Box>
        ))}
      </Stack>
    </Stack>
  );
}
