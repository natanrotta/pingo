import { useMemo, useState } from "react";
import { Box, Flex, Heading, Skeleton, Stack, Text } from "@chakra-ui/react";
import { useTranslation } from "react-i18next";
import { useSearchParams } from "react-router-dom";
import { ROUTE_PATHS } from "@/app/router/RoutePaths";
import { FiBookOpen, FiBot, FiCode, FiSearch } from "@/shared/components/icons";
import { EmptyState } from "@/shared/components/ui/EmptyState";
import { FilterBar } from "@/shared/components/ui/FilterBar";
import { Notice } from "@/shared/components/ui/Notice";
import { PageHeader } from "@/shared/components/ui/PageHeader";
import { SegmentedControl } from "@/shared/components/ui/SegmentedControl";
import {
  McpPromptItem,
  McpToolItem,
  RestEndpointItem,
} from "@/modules/account/presentation/components/ReferenceItems";
import { useMcpReference } from "@/modules/account/presentation/hooks/useMcpReference";
import { resolveApiEndpoints } from "@/modules/account/presentation/utils/apiUrl";
import {
  MCP_GROUPS,
  mcpGroupOf,
} from "@/modules/account/presentation/utils/mcpReference";
import {
  REST_ENDPOINTS,
  REST_GROUPS,
} from "@/modules/account/presentation/utils/publicApiReference";

type Surface = "rest" | "mcp";

/** The send examples share one route: count each method and path once. */
const REST_ROUTE_COUNT = new Set(
  REST_ENDPOINTS.map(({ method, path }) => `${method} ${path}`),
).size;

const matches = (query: string, ...fields: string[]): boolean =>
  !query || fields.some((field) => field.toLowerCase().includes(query));

/** A titled group of the reference. */
function Group({
  id,
  title,
  count,
  children,
}: {
  id: string;
  title: string;
  count: number;
  children: React.ReactNode;
}) {
  return (
    <Box as="section" aria-labelledby={id}>
      <Flex align="baseline" gap="2" mb="2.5">
        <Heading id={id} as="h2" fontSize="sm" fontWeight="semibold">
          {title}
        </Heading>
        <Text fontSize="xs" color="text.muted">
          {count}
        </Text>
      </Flex>
      <Stack gap="2">{children}</Stack>
    </Box>
  );
}

/**
 * The reference of the public surface, like a Swagger: every REST route of
 * `/api/v1` and every tool and prompt of the MCP server, each opening to show
 * how it works. The MCP list comes from the server itself.
 */
export function ApiReferencePage() {
  const { t } = useTranslation("settings");
  const [params, setParams] = useSearchParams();
  const surface: Surface = params.get("surface") === "mcp" ? "mcp" : "rest";
  const [search, setSearch] = useState("");
  const query = search.trim().toLowerCase();
  const baseUrl = useMemo(() => resolveApiEndpoints().rest, []);
  const mcpQuery = useMcpReference();

  const setSurface = (next: Surface) =>
    setParams(
      (current) => {
        const updated = new URLSearchParams(current);
        if (next === "rest") updated.delete("surface");
        else updated.set("surface", next);
        return updated;
      },
      { replace: true },
    );

  const restGroups = useMemo(
    () =>
      REST_GROUPS.map((group) => ({
        group,
        endpoints: REST_ENDPOINTS.filter(
          (endpoint) =>
            endpoint.group === group &&
            matches(
              query,
              endpoint.path,
              endpoint.name,
              endpoint.method,
              endpoint.description,
            ),
        ),
      })).filter(({ endpoints }) => endpoints.length > 0),
    [query],
  );

  const mcpGroups = useMemo(() => {
    const tools = (mcpQuery.data?.tools ?? []).filter((tool) =>
      matches(query, tool.name, tool.title, tool.description),
    );
    return MCP_GROUPS.map((group) => ({
      group,
      tools: tools.filter((tool) => mcpGroupOf(tool.name) === group),
    })).filter(({ tools: inGroup }) => inGroup.length > 0);
  }, [mcpQuery.data, query]);

  const prompts = useMemo(
    () =>
      (mcpQuery.data?.prompts ?? []).filter((prompt) =>
        matches(query, prompt.name, prompt.title, prompt.description),
      ),
    [mcpQuery.data, query],
  );

  const mcpCount = mcpQuery.data?.tools.length;
  const isEmpty =
    surface === "rest"
      ? restGroups.length === 0
      : mcpQuery.isSuccess && mcpGroups.length === 0 && prompts.length === 0;

  return (
    <>
      <PageHeader
        icon={FiBookOpen}
        parent={{ label: t("apiPage.title"), to: ROUTE_PATHS.api }}
        title={t("apiReference.title")}
        description={t("apiReference.description")}
        actions={
          <>
            <Box w={{ base: "full", md: "280px" }} role="search">
              <FilterBar
                size="sm"
                searchValue={search}
                onSearchChange={setSearch}
                searchPlaceholder={t("apiReference.search")}
              />
            </Box>
            <SegmentedControl<Surface>
              ariaLabel={t("apiReference.surface")}
              value={surface}
              onChange={setSurface}
              options={[
                {
                  value: "rest",
                  icon: <FiCode />,
                  label: t("apiReference.rest", { count: REST_ROUTE_COUNT }),
                },
                {
                  value: "mcp",
                  icon: <FiBot />,
                  label:
                    mcpCount === undefined
                      ? t("apiReference.mcpLoading")
                      : t("apiReference.mcp", { count: mcpCount }),
                },
              ]}
            />
          </>
        }
      />
      <Stack gap="5" maxW="1180px" data-cy="api-reference">
        {surface === "rest" ? (
          <Text fontSize="sm" color="text.secondary">
            {t("apiReference.restIntro")}{" "}
            <Text as="span" textStyle="mono" fontSize="xs">
              {baseUrl}
            </Text>
          </Text>
        ) : (
          <Text fontSize="sm" color="text.secondary">
            {t("apiReference.mcpIntro")}
          </Text>
        )}

        {surface === "mcp" && mcpQuery.isPending ? (
          <Stack gap="2" data-cy="api-reference-loading">
            {[0, 1, 2, 3, 4].map((index) => (
              <Skeleton key={index} h="12" borderRadius="xl" />
            ))}
          </Stack>
        ) : null}

        {surface === "mcp" && mcpQuery.isError ? (
          <Notice tone="error">{t("apiReference.mcpError")}</Notice>
        ) : null}

        {isEmpty ? (
          <EmptyState
            icon={FiSearch}
            title={t("apiReference.empty")}
            description={t("apiReference.emptyDescription")}
            actionLabel={t("apiReference.clearSearch")}
            onAction={() => setSearch("")}
            size="sm"
          />
        ) : null}

        {surface === "rest"
          ? restGroups.map(({ group, endpoints }) => (
              <Group
                key={group}
                id={`rest-group-${group}`}
                title={t(`apiReference.restGroups.${group}`)}
                count={endpoints.length}
              >
                {endpoints.map((endpoint) => (
                  <RestEndpointItem
                    key={endpoint.id}
                    endpoint={endpoint}
                    baseUrl={baseUrl}
                  />
                ))}
              </Group>
            ))
          : null}

        {surface === "mcp" ? (
          <>
            {mcpGroups.map(({ group, tools }) => (
              <Group
                key={group}
                id={`mcp-group-${group}`}
                title={t(`apiReference.mcpGroups.${group}`)}
                count={tools.length}
              >
                {tools.map((tool) => (
                  <McpToolItem key={tool.name} tool={tool} />
                ))}
              </Group>
            ))}
            {prompts.length > 0 ? (
              <Group
                id="mcp-group-prompts"
                title={t("apiReference.prompts")}
                count={prompts.length}
              >
                {prompts.map((prompt) => (
                  <McpPromptItem key={prompt.name} prompt={prompt} />
                ))}
              </Group>
            ) : null}
          </>
        ) : null}
      </Stack>
    </>
  );
}
