import { memo, useId, useState, type ReactNode } from "react";
import { Badge, Box, chakra, Flex, Icon, Stack, Text } from "@chakra-ui/react";
import { useTranslation } from "react-i18next";
import type {
  AccountEventMessage,
  BatchCompletedMessage,
  McpPromptReferenceDTO,
  McpToolReferenceDTO,
} from "@pingo/shared-types";
import { FiChevronRight } from "@/shared/components/icons";
import { CodeSnippet } from "@/modules/account/presentation/components/CodeSnippet";
import {
  mcpExampleCall,
  mcpParams,
} from "@/modules/account/presentation/utils/mcpReference";
import type {
  RestEndpoint,
  RestMethod,
} from "@/modules/account/presentation/utils/publicApiReference";

const METHOD_TONES: Record<RestMethod, { bg: string; color: string }> = {
  GET: { bg: "status.success.bg", color: "status.success.fg" },
  POST: { bg: "status.info.bg", color: "status.info.fg" },
  DELETE: { bg: "status.error.bg", color: "status.error.fg" },
};

interface DisclosureProps {
  id: string;
  header: ReactNode;
  children: ReactNode;
  dataCy: string;
}

/** A line of the reference that opens to show how it works. */
function Disclosure({ id, header, children, dataCy }: DisclosureProps) {
  const [isOpen, setOpen] = useState(false);
  const panelId = useId();
  return (
    <Box
      id={id}
      borderWidth="1px"
      borderColor={isOpen ? "border.default" : "border.subtle"}
      borderRadius="xl"
      bg="bg.surface"
      scrollMarginTop="24"
      transition="border-color 150ms ease"
      data-cy={dataCy}
    >
      <chakra.button
        type="button"
        aria-expanded={isOpen}
        aria-controls={panelId}
        onClick={() => setOpen((open) => !open)}
        display="flex"
        alignItems="center"
        gap="3"
        w="full"
        px="4"
        py="3"
        textAlign="start"
        borderRadius="xl"
        _hover={{ bg: "bg.hover" }}
        _focusVisible={{
          outline: "2px solid",
          outlineColor: "border.focus",
          outlineOffset: "-2px",
        }}
      >
        <Icon
          boxSize="3.5"
          color="text.muted"
          flexShrink={0}
          transform={isOpen ? "rotate(90deg)" : undefined}
          transition="transform 150ms ease"
          aria-hidden
        >
          <FiChevronRight />
        </Icon>
        {header}
      </chakra.button>
      {isOpen ? (
        <Stack
          id={panelId}
          gap="4"
          px="4"
          pt="1"
          pb="4"
          borderTopWidth="1px"
          borderColor="border.subtle"
        >
          {children}
        </Stack>
      ) : null}
    </Box>
  );
}

function Label({ children }: { children: ReactNode }) {
  return (
    <Text fontSize="xs" fontWeight="semibold" color="text.secondary" mt="3">
      {children}
    </Text>
  );
}

/** Text that may carry `code` in backticks, as the descriptions do. */
function Prose({ text }: { text: string }) {
  return (
    <Text fontSize="sm" color="text.primary" whiteSpace="pre-wrap" mt="3">
      {text.split(/(`[^`]+`)/g).map((part, index) =>
        part.startsWith("`") && part.endsWith("`") ? (
          <chakra.code
            key={index}
            textStyle="mono"
            fontSize="0.85em"
            px="1"
            py="0.5"
            borderRadius="sm"
            bg="bg.subtle"
          >
            {part.slice(1, -1)}
          </chakra.code>
        ) : (
          part
        ),
      )}
    </Text>
  );
}

interface RestEndpointItemProps {
  endpoint: RestEndpoint;
  baseUrl: string;
}

/** One route of the REST API: method, path and name; open, how to call it. */
export const RestEndpointItem = memo(function RestEndpointItem({
  endpoint,
  baseUrl,
}: RestEndpointItemProps) {
  const { t } = useTranslation("settings");
  const tone = METHOD_TONES[endpoint.method];
  const body =
    endpoint.body === undefined ? null : JSON.stringify(endpoint.body, null, 2);
  const curl = [
    `curl -X ${endpoint.method} "${baseUrl}${endpoint.path}"`,
    `  -H "Authorization: Bearer ${t("connect.tokenPlaceholder")}"`,
    ...(endpoint.fileBody
      ? [`  -H "Content-Type: ${endpoint.fileBody.contentType}"`]
      : body
        ? [`  -H "Content-Type: application/json"`]
        : []),
    ...(endpoint.headers ?? []).map(
      ({ key, value }) =>
        `  -H "${key}: ${value === "{{$guid}}" ? "$(uuidgen)" : value}"`,
    ),
    ...(endpoint.fileBody
      ? ["  --data-binary @document.pdf"]
      : body
        ? [`  -d '${JSON.stringify(endpoint.body)}'`]
        : []),
  ].join(" \\\n");

  return (
    <Disclosure
      id={`rest-${endpoint.id}`}
      dataCy={`api-reference-rest-${endpoint.id}`}
      header={
        <Flex align="center" gap="3" flex="1" minW={0} wrap="wrap">
          <Badge
            w="16"
            justifyContent="center"
            bg={tone.bg}
            color={tone.color}
            textStyle="mono"
            fontSize="2xs"
            fontWeight="bold"
            flexShrink={0}
          >
            {endpoint.method}
          </Badge>
          <Text
            textStyle="mono"
            fontSize="sm"
            color="text.primary"
            wordBreak="break-all"
          >
            {endpoint.path}
          </Text>
          <Text fontSize="sm" color="text.muted" flex="1" minW="max-content">
            {endpoint.name}
          </Text>
          {endpoint.needsAccountToken ? (
            <Badge variant="outline" fontSize="2xs">
              {t("apiReference.accountToken")}
            </Badge>
          ) : null}
          {endpoint.capability ? (
            <Badge variant="outline" fontSize="2xs">
              {t("apiReference.capability", {
                capability: endpoint.capability,
              })}
            </Badge>
          ) : null}
        </Flex>
      }
    >
      <Prose text={endpoint.description} />
      {endpoint.headers?.length ? (
        <Box>
          <Label>{t("apiReference.headers")}</Label>
          <Stack gap="1.5" mt="2">
            {endpoint.headers.map((header) => (
              <Flex key={header.key} gap="2" fontSize="sm" wrap="wrap">
                <Text textStyle="mono" fontSize="xs" color="text.primary">
                  {header.key}
                </Text>
                <Text color="text.muted" fontSize="xs">
                  {header.description}
                </Text>
              </Flex>
            ))}
          </Stack>
        </Box>
      ) : null}
      {body ? (
        <Box>
          <Label>{t("apiReference.body")}</Label>
          <Box mt="2">
            <CodeSnippet value={body} copyLabel={t("apiReference.copy")} />
          </Box>
        </Box>
      ) : null}
      <Box>
        <Label>{t("apiReference.curl")}</Label>
        <Box mt="2">
          <CodeSnippet value={curl} copyLabel={t("apiReference.copy")} />
        </Box>
      </Box>
    </Disclosure>
  );
});

/** One tool of the MCP server: its name and what it does; open, its
 *  arguments and a call to copy. */
export const McpToolItem = memo(function McpToolItem({
  tool,
}: {
  tool: McpToolReferenceDTO;
}) {
  const { t } = useTranslation("settings");
  const params = mcpParams(tool);
  return (
    <Disclosure
      id={`mcp-${tool.name}`}
      dataCy={`api-reference-mcp-${tool.name}`}
      header={
        <Flex align="center" gap="3" flex="1" minW={0} wrap="wrap">
          <Text textStyle="mono" fontSize="sm" color="text.primary">
            {tool.name}
          </Text>
          <Text fontSize="sm" color="text.muted" flex="1" minW="max-content">
            {tool.title}
          </Text>
          <Badge
            bg={tool.readOnly ? "status.success.bg" : "status.warning.bg"}
            color={tool.readOnly ? "status.success.fg" : "status.warning.fg"}
            fontSize="2xs"
            title={tool.readOnly ? undefined : t("apiReference.writeHint")}
          >
            {tool.readOnly ? t("apiReference.read") : t("apiReference.write")}
          </Badge>
        </Flex>
      }
    >
      <Prose text={tool.description} />
      {tool.readOnly ? null : (
        <Text fontSize="xs" color="text.muted">
          {t("apiReference.writeHint")}
        </Text>
      )}
      <Box>
        <Label>{t("apiReference.params")}</Label>
        {params.length === 0 ? (
          <Text fontSize="sm" color="text.muted" mt="2">
            {t("apiReference.noParams")}
          </Text>
        ) : (
          <Stack
            as="dl"
            gap="0"
            mt="2"
            borderWidth="1px"
            borderColor="border.subtle"
            borderRadius="lg"
            overflow="hidden"
          >
            {params.map((param, index) => (
              <Box
                key={param.name}
                px="3"
                py="2.5"
                borderTopWidth={index === 0 ? 0 : "1px"}
                borderColor="border.subtle"
              >
                <Flex as="dt" align="baseline" gap="2" wrap="wrap">
                  <Text textStyle="mono" fontSize="xs" fontWeight="semibold">
                    {param.name}
                  </Text>
                  <Text textStyle="mono" fontSize="xs" color="text.muted">
                    {param.type}
                  </Text>
                  <Text
                    fontSize="2xs"
                    color={param.required ? "status.error.fg" : "text.muted"}
                  >
                    {param.required
                      ? t("apiReference.required")
                      : t("apiReference.optional")}
                  </Text>
                </Flex>
                <Box as="dd" fontSize="xs" color="text.secondary" mt="0.5">
                  {param.description}
                  {param.values.length > 0 ? (
                    <Text as="span" textStyle="mono" color="text.muted">
                      {` (${param.values.join(" | ")})`}
                    </Text>
                  ) : null}
                </Box>
              </Box>
            ))}
          </Stack>
        )}
      </Box>
      <Box>
        <Label>{t("apiReference.call")}</Label>
        <Box mt="2">
          <CodeSnippet
            value={mcpExampleCall(tool)}
            copyLabel={t("apiReference.copy")}
          />
        </Box>
      </Box>
    </Disclosure>
  );
});

/** A ready task of the MCP server, and the tools it uses. */
export const McpPromptItem = memo(function McpPromptItem({
  prompt,
}: {
  prompt: McpPromptReferenceDTO;
}) {
  const { t } = useTranslation("settings");
  return (
    <Disclosure
      id={`prompt-${prompt.name}`}
      dataCy={`api-reference-prompt-${prompt.name}`}
      header={
        <Flex align="center" gap="3" flex="1" minW={0} wrap="wrap">
          <Text textStyle="mono" fontSize="sm" color="text.primary">
            {prompt.name}
          </Text>
          <Text fontSize="sm" color="text.muted">
            {prompt.title}
          </Text>
        </Flex>
      }
    >
      <Prose text={prompt.description} />
      {prompt.arguments.length > 0 ? (
        <Box>
          <Label>{t("apiReference.params")}</Label>
          <Stack gap="1" mt="2">
            {prompt.arguments.map((argument) => (
              <Text key={argument.name} fontSize="xs" color="text.secondary">
                <chakra.span textStyle="mono" fontWeight="semibold">
                  {argument.name}
                </chakra.span>{" "}
                {argument.description}
              </Text>
            ))}
          </Stack>
        </Box>
      ) : null}
      <Box>
        <Label>{t("apiReference.promptTools")}</Label>
        <Flex gap="1.5" wrap="wrap" mt="2">
          {prompt.tools.map((name) => (
            <Badge key={name} variant="outline" textStyle="mono" fontSize="2xs">
              {name}
            </Badge>
          ))}
        </Flex>
      </Box>
    </Disclosure>
  );
});

/** One event of the account: its type and what it means; open, the body a
 *  webhook gets. */
export const EventItem = memo(function EventItem({
  sample,
  label,
  hint,
}: {
  sample: AccountEventMessage | BatchCompletedMessage;
  label: string;
  hint?: string;
}) {
  const { t } = useTranslation("settings");
  return (
    <Disclosure
      id={`event-${sample.type}`}
      dataCy={`api-reference-event-${sample.type}`}
      header={
        <Flex align="center" gap="3" flex="1" minW={0} wrap="wrap">
          <Text textStyle="mono" fontSize="sm" color="text.primary">
            {sample.type}
          </Text>
          <Text fontSize="sm" color="text.muted">
            {label}
          </Text>
        </Flex>
      }
    >
      {hint ? <Prose text={hint} /> : null}
      <Box>
        <Label>{t("apiReference.eventBody")}</Label>
        <Box mt="2">
          <CodeSnippet
            value={JSON.stringify(sample, null, 2)}
            copyLabel={t("apiReference.copy")}
          />
        </Box>
      </Box>
    </Disclosure>
  );
});
