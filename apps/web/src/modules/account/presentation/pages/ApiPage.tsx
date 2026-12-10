import { useCallback, useMemo, useState } from "react";
import { Button, Flex, Icon, useDisclosure } from "@chakra-ui/react";
import { useTranslation } from "react-i18next";
import { Link as RouterLink } from "react-router-dom";
import { ROUTE_PATHS } from "@/app/router/RoutePaths";
import {
  FiBookOpen,
  FiCode,
  FiDownload,
  FiPlus,
} from "@/shared/components/icons";
import { PageHeader } from "@/shared/components/ui/PageHeader";
import { useNotify } from "@/shared/hooks/useNotify";
import { downloadJson } from "@/shared/utils/download";
import { useAgentsList } from "@/modules/ai-actions";
import { ApiStatusCard } from "@/modules/account/presentation/components/ApiStatusCard";
import { ApiTokensPanel } from "@/modules/account/presentation/components/ApiTokensPanel";
import { OAuthGrantsPanel } from "@/modules/account/presentation/components/OAuthGrantsPanel";
import { ConnectPanel } from "@/modules/account/presentation/components/ConnectPanel";
import {
  CreateApiTokenModal,
  type CreatedToken,
} from "@/modules/account/presentation/components/CreateApiTokenModal";
import { useApiStatus } from "@/modules/account/presentation/hooks/useApiStatus";
import { resolveApiEndpoints } from "@/modules/account/presentation/utils/apiUrl";
import { buildPostmanCollection } from "@/modules/account/presentation/utils/postmanCollection";

/**
 * API e MCP: whether the API answers, the account's tokens, the applications
 * connected by OAuth, and how a system connects: by MCP at the URL of an
 * agent, or by REST.
 */
export function ApiPage() {
  const { t } = useTranslation("settings");
  const { showSuccess } = useNotify();
  const endpoints = useMemo(() => resolveApiEndpoints(), []);
  const statusQuery = useApiStatus();
  const agentsQuery = useAgentsList();
  const agents = useMemo(
    () =>
      (agentsQuery.data ?? []).map(({ id, key, name, color }) => ({
        id,
        key,
        name,
        color,
      })),
    [agentsQuery.data],
  );
  const createModal = useDisclosure();
  // The token made on this screen fills the Conectar values until the screen
  // closes or the token is revoked; it is never stored anywhere.
  const [created, setCreated] = useState<CreatedToken | null>(null);

  const handleRevoked = useCallback(
    (id: string) =>
      setCreated((current) => (current?.id === id ? null : current)),
    [],
  );

  const handleDownloadCollection = useCallback(() => {
    downloadJson(
      "pingo-api.postman_collection.json",
      buildPostmanCollection(endpoints.rest),
    );
    showSuccess(t("apiPage.collection.success"));
  }, [endpoints.rest, showSuccess, t]);

  return (
    <>
      <PageHeader
        icon={FiCode}
        title={t("apiPage.title")}
        description={t("apiPage.description")}
        actions={
          <>
            <Button variant="outline" asChild>
              <RouterLink
                to={ROUTE_PATHS.apiReference}
                data-cy="api-reference-link"
              >
                <Icon boxSize={3.5}>
                  <FiBookOpen />
                </Icon>
                {t("apiPage.reference")}
              </RouterLink>
            </Button>
            <Button variant="outline" onClick={handleDownloadCollection}>
              <Icon boxSize={3.5}>
                <FiDownload />
              </Icon>
              {t("apiPage.collection.button")}
            </Button>
            <Button onClick={createModal.onOpen}>
              <Icon boxSize={3.5}>
                <FiPlus />
              </Icon>
              {t("apiPage.newToken")}
            </Button>
          </>
        }
      />
      <Flex
        direction={{ base: "column", xl: "row" }}
        align={{ base: "stretch", xl: "flex-start" }}
        gap="4"
      >
        <Flex direction="column" gap="4" flex="1" minW={0}>
          <ApiStatusCard
            mcpUrl={endpoints.mcp}
            status={statusQuery.data}
            isDown={statusQuery.isError}
          />
          <ApiTokensPanel
            agents={agents}
            onCreate={createModal.onOpen}
            onRevoked={handleRevoked}
          />
          <OAuthGrantsPanel />
        </Flex>
        <ConnectPanel
          restUrl={endpoints.rest}
          mcpUrl={endpoints.mcp}
          agents={agents}
          token={created?.token ?? null}
          onDownloadCollection={handleDownloadCollection}
        />
      </Flex>
      <CreateApiTokenModal
        isOpen={createModal.open}
        onClose={createModal.onClose}
        agents={agents}
        onCreated={setCreated}
      />
    </>
  );
}
