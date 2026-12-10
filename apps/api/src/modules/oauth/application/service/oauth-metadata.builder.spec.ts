import { buildOAuthProtectedResourceMetadata } from "@modelcontextprotocol/server";
import { mcpResource } from "@modules/oauth/domain/value-object/mcp-resource";
import {
  buildAuthorizationServerMetadata,
  buildProtectedResourceMetadata,
  oauthIssuer,
} from "./oauth-metadata.builder";

const API = "https://api.test";

describe("the authorization server metadata (RFC 8414)", () => {
  const metadata = buildAuthorizationServerMetadata(`${API}/`);

  it("names the issuer and its endpoints on the API's own origin", () => {
    expect(metadata).toMatchObject({
      issuer: API,
      authorization_endpoint: `${API}/oauth/authorize`,
      token_endpoint: `${API}/oauth/token`,
      registration_endpoint: `${API}/oauth/register`,
    });
    expect(oauthIssuer(`${API}/`)).toBe(API);
  });

  it("offers the authorization code with PKCE S256 to public clients, and nothing else", () => {
    expect(metadata).toMatchObject({
      response_types_supported: ["code"],
      grant_types_supported: ["authorization_code", "refresh_token"],
      token_endpoint_auth_methods_supported: ["none"],
      code_challenge_methods_supported: ["S256"],
      client_id_metadata_document_supported: true,
      authorization_response_iss_parameter_supported: true,
    });
  });
});

describe("the protected resource metadata (RFC 9728)", () => {
  it.each([null, "sdr-bot"])(
    "is what the MCP SDK builds for the same URL (agent %s)",
    (agentKey) => {
      const resource = mcpResource(API, agentKey)!;
      const ours = buildProtectedResourceMetadata(API, resource);
      const sdk = buildOAuthProtectedResourceMetadata({
        oauthMetadata: buildAuthorizationServerMetadata(API) as never,
        resourceServerUrl: new URL(resource.url),
        scopesSupported: ["mcp"],
        resourceName: "Pingo",
      });
      expect(ours).toMatchObject({
        resource: sdk.resource,
        authorization_servers: sdk.authorization_servers,
        scopes_supported: sdk.scopes_supported,
        resource_name: sdk.resource_name,
      });
      expect(ours["bearer_methods_supported"]).toEqual(["header"]);
    },
  );
});
