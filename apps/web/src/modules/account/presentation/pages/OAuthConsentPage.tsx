import { useCallback, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import {
  Box,
  Button,
  Flex,
  Heading,
  Skeleton,
  Stack,
  Text,
  chakra,
} from "@chakra-ui/react";
import { useTranslation } from "react-i18next";
import { AgentAvatar } from "@/shared/components/ui/AgentAvatar";
import { Notice } from "@/shared/components/ui/Notice";
import { StatusBadge } from "@/shared/components/ui/StatusBadge";
import type {
  OAuthConsentAgent,
  OAuthConsentPreview,
} from "@/modules/account/domain/entities/OAuth";
import {
  useDecideOAuthConsent,
  useOAuthConsentPreview,
} from "@/modules/account/presentation/hooks/useOAuth";
import {
  isSafeRedirect,
  readAuthorizationParams,
} from "@/modules/account/presentation/utils/oauthRequest";

/** The refusals the API sends this screen in `?error=`. Any other value is
 *  shown as the generic one: the URL is a stranger's text. */
const KNOWN_ERRORS = [
  "OAUTH_CLIENT_INVALID",
  "OAUTH_REDIRECT_URI_INVALID",
  "OAUTH_REQUEST_INVALID",
] as const;

const leave = (url: string): void => window.location.assign(url);

/**
 * The consent of an OAuth connection to the MCP server: who asks, where the
 * user goes back to, and which agent the connection is. It sits outside the
 * shell: the user comes from another application and returns to it.
 */
export function OAuthConsentPage() {
  const { t } = useTranslation("settings");
  const [search] = useSearchParams();
  const params = useMemo(() => readAuthorizationParams(search), [search]);
  const refusal = search.get("error");
  const previewQuery = useOAuthConsentPreview(params, refusal === null);

  return (
    <Flex
      minH="100vh"
      bg="bg.canvas"
      align="center"
      justify="center"
      px={4}
      py={8}
    >
      <Box
        as="main"
        data-cy="oauth-consent"
        w="full"
        maxW="md"
        bg="bg.surface"
        borderWidth="1px"
        borderColor="border.subtle"
        borderRadius="2xl"
        boxShadow="shadow.card"
        p={{ base: 6, md: 8 }}
      >
        {refusal !== null ? (
          <Refused
            reason={t(
              (KNOWN_ERRORS as readonly string[]).includes(refusal)
                ? `oauthConsent.refused.${refusal}`
                : "oauthConsent.refused.generic",
            )}
          />
        ) : previewQuery.isPending ? (
          <Stack gap={4} aria-busy="true" data-cy="oauth-consent-loading">
            <Skeleton h="14px" w="30%" borderRadius="md" />
            <Skeleton h="28px" w="80%" borderRadius="md" />
            <Skeleton h="64px" borderRadius="md" />
            <Skeleton h="48px" borderRadius="md" />
            <Skeleton h="40px" borderRadius="md" />
          </Stack>
        ) : previewQuery.isError ? (
          <Refused
            reason={
              previewQuery.error instanceof Error
                ? previewQuery.error.message
                : t("oauthConsent.refused.generic")
            }
          />
        ) : (
          <Consent preview={previewQuery.data} params={params} />
        )}
      </Box>
    </Flex>
  );
}

function Refused({ reason }: { reason: string }) {
  const { t } = useTranslation("settings");
  return (
    <Stack gap={4}>
      <Heading as="h1" textStyle="display" color="text.primary">
        {t("oauthConsent.refused.title")}
      </Heading>
      <Notice tone="error">{reason}</Notice>
      <Text fontSize="sm" color="text.secondary">
        {t("oauthConsent.refused.hint")}
      </Text>
    </Stack>
  );
}

interface ConsentProps {
  preview: OAuthConsentPreview;
  params: ReturnType<typeof readAuthorizationParams>;
}

function Consent({ preview, params }: ConsentProps) {
  const { t } = useTranslation(["settings", "common"]);
  const decide = useDecideOAuthConsent();
  const { client, agents, requestedAgentKey, lockedAgentId } = preview;
  // The URL of one agent can only be that agent; with no agent of that key
  // there is nothing to approve.
  const isLocked = requestedAgentKey !== null;
  const choices = useMemo(
    () => (isLocked ? agents.filter(({ id }) => id === lockedAgentId) : agents),
    [agents, isLocked, lockedAgentId],
  );
  const [picked, setPicked] = useState<string | null>(null);
  const [leftTo, setLeftTo] = useState<"approve" | "deny" | null>(null);
  const [badRedirect, setBadRedirect] = useState(false);

  const only = choices.length === 1 ? choices[0] : undefined;
  const chosen =
    choices.find(({ id }) => id === (isLocked ? lockedAgentId : picked)) ??
    (only?.active ? only : undefined);
  const canApprove = chosen?.active === true;

  const send = useCallback(
    (decision: "approve" | "deny") => {
      setLeftTo(decision);
      decide.mutate(
        {
          params,
          decision,
          ...(decision === "approve" && chosen ? { agentId: chosen.id } : {}),
        },
        {
          onSuccess: ({ redirectUrl }) => {
            if (isSafeRedirect(redirectUrl)) leave(redirectUrl);
            else setBadRedirect(true);
          },
          onError: () => setLeftTo(null),
        },
      );
    },
    [chosen, decide, params],
  );

  // After the answer the browser is leaving: the buttons stay busy.
  const isBusy = leftTo !== null && !badRedirect;

  return (
    <Stack gap={5}>
      <Stack gap={2}>
        <Text textStyle="label" color="text.brand">
          {t("common:platform.name")}
        </Text>
        <Heading as="h1" textStyle="display" color="text.primary">
          {t("oauthConsent.title", { name: client.name })}
        </Heading>
        <Text color="text.secondary" fontSize="md">
          {t("oauthConsent.subtitle")}
        </Text>
      </Stack>

      <Stack
        gap={2}
        bg="bg.sunken"
        borderRadius="md"
        p={3}
        data-cy="oauth-consent-client"
      >
        <Flex align="center" justify="space-between" gap={3}>
          <Text fontSize="sm" fontWeight="semibold" truncate>
            {client.name}
          </Text>
          <StatusBadge
            status="warning"
            label={t("oauthConsent.unverified")}
            hideDot
          />
        </Flex>
        <Text fontSize="sm" color="text.secondary">
          {t("oauthConsent.returnsTo")}{" "}
          <Text as="span" textStyle="mono" color="text.primary">
            {client.redirectHost}
          </Text>
        </Text>
        <Text fontSize="xs" color="text.muted">
          {t("oauthConsent.unverifiedHint")}
        </Text>
      </Stack>

      <Stack gap={2}>
        <Text textStyle="label" id="oauth-consent-agent">
          {t("oauthConsent.agent.label")}
        </Text>
        {isLocked && !lockedAgentId ? (
          <Notice tone="error">
            {t("oauthConsent.agent.missing", { key: requestedAgentKey })}
          </Notice>
        ) : choices.length === 0 ? (
          <Notice tone="warning">{t("oauthConsent.agent.none")}</Notice>
        ) : (
          <Stack
            role="radiogroup"
            aria-labelledby="oauth-consent-agent"
            gap={2}
          >
            {choices.map((agent) => (
              <AgentChoice
                key={agent.id}
                agent={agent}
                isChecked={chosen?.id === agent.id}
                isReadOnly={isLocked}
                onPick={setPicked}
              />
            ))}
          </Stack>
        )}
        <Text fontSize="xs" color="text.muted">
          {t(
            isLocked ? "oauthConsent.agent.locked" : "oauthConsent.agent.hint",
          )}
        </Text>
      </Stack>

      {badRedirect ? (
        <Notice tone="error">{t("oauthConsent.badRedirect")}</Notice>
      ) : null}

      <Flex gap={3} justify="flex-end" wrap="wrap">
        <Button
          variant="outline"
          onClick={() => send("deny")}
          loading={isBusy && leftTo === "deny"}
          disabled={isBusy}
        >
          {t("oauthConsent.deny")}
        </Button>
        <Button
          onClick={() => send("approve")}
          loading={isBusy && leftTo === "approve"}
          disabled={isBusy || !canApprove}
        >
          {t("oauthConsent.approve")}
        </Button>
      </Flex>
    </Stack>
  );
}

interface AgentChoiceProps {
  agent: OAuthConsentAgent;
  isChecked: boolean;
  /** The only possible agent: shown, not chosen. */
  isReadOnly: boolean;
  onPick: (id: string) => void;
}

function AgentChoice({
  agent,
  isChecked,
  isReadOnly,
  onPick,
}: AgentChoiceProps) {
  const { t } = useTranslation("settings");
  return (
    <chakra.button
      type="button"
      role="radio"
      aria-checked={isChecked}
      disabled={!agent.active}
      display="flex"
      alignItems="center"
      gap={3}
      w="full"
      textAlign="start"
      px={3}
      py={2.5}
      bg="bg.surface"
      borderWidth="1px"
      borderRadius="md"
      borderColor={isChecked ? "border.focus" : "border.default"}
      cursor={agent.active && !isReadOnly ? "pointer" : "default"}
      _disabled={{ opacity: 0.6, cursor: "not-allowed" }}
      _focusVisible={{ outline: "2px solid", outlineColor: "border.focus" }}
      onClick={() => {
        if (!isReadOnly) onPick(agent.id);
      }}
    >
      <AgentAvatar color={agent.color} size={28} />
      <Stack gap={0} flex="1" minW={0}>
        <Text fontSize="sm" fontWeight="semibold" truncate>
          {agent.name}
        </Text>
        <Text textStyle="mono" fontSize="xs" color="text.secondary" truncate>
          {agent.key}
        </Text>
      </Stack>
      {agent.active ? null : (
        <StatusBadge status="neutral" label={t("oauthConsent.agent.off")} />
      )}
    </chakra.button>
  );
}
