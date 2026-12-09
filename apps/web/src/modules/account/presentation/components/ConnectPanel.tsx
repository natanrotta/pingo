import { memo, useState, type ReactNode } from "react";
import { Box, Button, Flex, Icon, Stack, Text } from "@chakra-ui/react";
import { useTranslation } from "react-i18next";
import { FiCode, FiDownload, FiEye, FiEyeOff } from "@/shared/components/icons";
import { CopyButton } from "@/shared/components/ui/CopyButton";
import { SelectField } from "@/shared/components/forms/SelectField";
import { CopyField } from "@/shared/components/ui/CopyField";
import { Panel } from "@/shared/components/ui/Panel";
import { SegmentedControl } from "@/shared/components/ui/SegmentedControl";
import { ToneTile } from "@/shared/components/ui/ToneTile";

type ConnectTab = "mcp" | "rest";
/** How an MCP client proves who it is: the user signs in (OAuth), or a token
 *  goes in a header. */
type McpAuth = "login" | "token";

/** The token's first characters, the rest hidden: enough to tell it apart. */
const maskToken = (token: string): string =>
  `${token.slice(0, 8)}${"•".repeat(12)}`;

interface ConnectPanelProps {
  restUrl: string;
  mcpUrl: string;
  /** The account's agents: the MCP connects at the URL of one of them. */
  agents: { id: string; key: string; name: string }[];
  /** The token created on this screen, while it is still shown; otherwise an
   *  example to replace. */
  token: string | null;
  onDownloadCollection: () => void;
}

/** A block of text to paste, with its copy button; `shown` may hide part of
 *  what is copied. */
function Snippet({
  value,
  shown,
  copyLabel,
  dataCy,
}: {
  value: string;
  shown: string;
  copyLabel: string;
  dataCy: string;
}) {
  return (
    <Box position="relative">
      <Box
        as="pre"
        data-cy={dataCy}
        bg="bg.ink"
        color="text.onInk"
        borderRadius="lg"
        textStyle="mono"
        fontSize="xs"
        lineHeight="1.6"
        p="3"
        pr="10"
        whiteSpace="pre-wrap"
        wordBreak="break-all"
      >
        {shown}
      </Box>
      <CopyButton
        value={value}
        ariaLabel={copyLabel}
        position="absolute"
        top="1.5"
        right="1.5"
        size="xs"
        color="text.rail"
        _hover={{ color: "text.onInk", bg: "border.rail" }}
      />
    </Box>
  );
}

/** The entry of the `mcpServers` object every MCP client reads: the server's
 *  URL and the header that carries the token. */
const mcpConfig = (url: string, bearer: string): string =>
  JSON.stringify(
    {
      mcpServers: {
        pingo: {
          type: "http",
          url,
          headers: { Authorization: `Bearer ${bearer}` },
        },
      },
    },
    null,
    2,
  );

/** A numbered step: the number on a line that joins the steps. */
function Step({
  number,
  isLast,
  text,
  children,
}: {
  number: number;
  isLast: boolean;
  text: string;
  children?: ReactNode;
}) {
  return (
    <Flex as="li" gap="3">
      <Flex direction="column" align="center" flexShrink={0}>
        <Flex
          aria-hidden
          boxSize="22px"
          borderRadius="full"
          bg="text.primary"
          color="bg.surface"
          fontSize="2xs"
          fontWeight="semibold"
          align="center"
          justify="center"
          fontVariantNumeric="tabular-nums"
        >
          {number}
        </Flex>
        {isLast ? null : <Box flex="1" w="1px" bg="border.default" mt="1" />}
      </Flex>
      <Stack gap="2" flex="1" minW={0} pt="0.5" pb={isLast ? 0 : 4.5}>
        <Text fontSize="sm" fontWeight="medium" color="text.primary">
          {text}
        </Text>
        {children}
      </Stack>
    </Flex>
  );
}

/**
 * "Conectar": how a system reaches this account, by MCP or by REST, with the
 * values of this deployment ready to copy. The MCP connects as an agent, in
 * the two ways the protocol has: the user signs in (the server's URL is all
 * the client needs, and the agent is chosen on the consent screen), or a
 * token in a header (the agent's key is in the URL). It names only the API
 * and the MCP, never a tool that uses them.
 */
export const ConnectPanel = memo(function ConnectPanel({
  restUrl,
  mcpUrl,
  agents,
  token,
  onDownloadCollection,
}: ConnectPanelProps) {
  const { t } = useTranslation("settings");
  const [tab, setTab] = useState<ConnectTab>("mcp");
  // Signing in is the default. A token made on this screen is there to be
  // used: it brings its values forward once, and they stay (as the example)
  // if it is revoked, until the other way is picked.
  const [pickedAuth, setPickedAuth] = useState<McpAuth | null>(null);
  if (token && pickedAuth === null) setPickedAuth("token");
  const auth: McpAuth = pickedAuth ?? "login";
  // Hidden by default; a new token starts hidden again.
  const [revealed, setRevealed] = useState<string | null>(null);
  const isRevealed = token !== null && revealed === token;
  const value = token ?? t("connect.tokenPlaceholder");
  const shown = token && !isRevealed ? maskToken(token) : value;
  const curlOf = (bearerValue: string) =>
    `curl ${restUrl}/devices -H "Authorization: Bearer ${bearerValue}"`;
  const curl = curlOf(value);
  // The first agent until another is chosen; with none, an example key: a
  // token of every agent creates the agent on its first connection.
  const [agentKey, setAgentKey] = useState("");
  const chosen = agents.find(({ key }) => key === agentKey) ?? agents[0];
  const agentUrl = `${mcpUrl}/a/${chosen?.key ?? t("connect.agentPlaceholder")}`;

  const fields = [
    { key: "url", value: agentUrl, shown: agentUrl },
    { key: "header", value: "Authorization", shown: "Authorization" },
    { key: "value", value: `Bearer ${value}`, shown: `Bearer ${shown}` },
  ];

  return (
    <Panel
      as="aside"
      data-cy="connect-panel"
      w={{ base: "full", xl: "440px" }}
      flexShrink={0}
      alignSelf="flex-start"
      title={t("connect.title")}
      description={t(
        tab === "mcp" && auth === "login"
          ? "connect.withLogin"
          : token
            ? "connect.withToken"
            : "connect.withoutToken",
      )}
      icon={<ToneTile icon={FiCode} tone="warning" />}
    >
      <Box px="4" pt="3.5">
        <SegmentedControl
          ariaLabel={t("connect.label")}
          isFitted
          value={tab}
          onChange={setTab}
          options={[
            { value: "mcp", label: t("connect.mcp") },
            { value: "rest", label: t("connect.rest") },
          ]}
        />
        {token && !(tab === "mcp" && auth === "login") ? (
          <Button
            size="xs"
            variant="ghost"
            mt="2"
            aria-pressed={isRevealed}
            onClick={() => setRevealed(isRevealed ? null : token)}
          >
            <Icon aria-hidden>{isRevealed ? <FiEyeOff /> : <FiEye />}</Icon>
            {t(isRevealed ? "connect.hide" : "connect.reveal")}
          </Button>
        ) : null}
      </Box>
      <Box as="ol" listStyleType="none" px="4" pt="4.5" pb="5" data-tab={tab}>
        {tab === "mcp" ? (
          <>
            <Box as="li" pb="4.5">
              <SegmentedControl
                ariaLabel={t("connect.authLabel")}
                isFitted
                value={auth}
                onChange={setPickedAuth}
                options={[
                  { value: "login", label: t("connect.authLogin") },
                  { value: "token", label: t("connect.authToken") },
                ]}
              />
            </Box>
            {auth === "login" ? (
              <>
                <Step number={1} isLast={false} text={t("connect.loginUrl")}>
                  <CopyField
                    size="sm"
                    label={t("connect.field.url")}
                    copyLabel={t("connect.copyField", {
                      field: t("connect.field.url"),
                    })}
                    value={mcpUrl}
                    displayValue={mcpUrl}
                  />
                </Step>
                <Step
                  number={2}
                  isLast={false}
                  text={t("connect.loginSignIn")}
                />
                <Step number={3} isLast text={t("connect.loginDone")} />
              </>
            ) : (
              <>
                <Step number={1} isLast={false} text={t("connect.mcpAgent")}>
                  {agents.length > 0 ? (
                    <SelectField
                      aria-label={t("connect.agent")}
                      value={chosen?.key ?? ""}
                      onChange={setAgentKey}
                      options={agents.map(({ key, name }) => ({
                        value: key,
                        label: name,
                      }))}
                    />
                  ) : (
                    <Text fontSize="xs" color="text.muted">
                      {t("connect.noAgents")}
                    </Text>
                  )}
                </Step>
                <Step number={2} isLast={false} text={t("connect.mcpConfig")}>
                  <Snippet
                    dataCy="connect-mcp-config"
                    value={mcpConfig(agentUrl, value)}
                    shown={mcpConfig(
                      agentUrl,
                      token && !isRevealed ? maskToken(token) : value,
                    )}
                    copyLabel={t("connect.copyConfig")}
                  />
                </Step>
                <Step number={3} isLast text={t("connect.mcpValues")}>
                  {fields.map((field) => (
                    <CopyField
                      key={field.key}
                      size="sm"
                      label={t(`connect.field.${field.key}`)}
                      copyLabel={t("connect.copyField", {
                        field: t(`connect.field.${field.key}`),
                      })}
                      value={field.value}
                      displayValue={field.shown}
                    />
                  ))}
                </Step>
              </>
            )}
          </>
        ) : (
          <>
            <Step number={1} isLast={false} text={t("connect.restHeader")}>
              <Snippet
                dataCy="connect-curl"
                value={curl}
                shown={curlOf(shown)}
                copyLabel={t("connect.copyCommand")}
              />
            </Step>
            <Step number={2} isLast text={t("connect.restCollection")}>
              <Button
                size="xs"
                variant="outline"
                alignSelf="flex-start"
                onClick={onDownloadCollection}
              >
                <Icon>
                  <FiDownload />
                </Icon>
                {t("apiPage.collection.button")}
              </Button>
            </Step>
          </>
        )}
      </Box>
    </Panel>
  );
});
