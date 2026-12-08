import { OAuthGrant, type OAuthGrantProps } from "./oauth-grant.entity";

const make = (overrides: Partial<OAuthGrantProps> = {}): OAuthGrant =>
  new OAuthGrant({
    id: "grant-1",
    accountId: "account-1",
    userId: "user-1",
    agentId: "agent-1",
    resource: "https://api.test/api/mcp",
    client: {
      clientId: "mcp_abc",
      name: "Claude",
      kind: "registered",
      uri: null,
    },
    createdAt: new Date("2026-12-01T10:00:00.000Z"),
    lastUsedAt: null,
    revokedAt: null,
    ...overrides,
  });

describe("OAuthGrant", () => {
  it("is listed with its client and its agent, and nothing secret", () => {
    const dto = make({
      lastUsedAt: new Date("2026-12-02T08:00:00.000Z"),
    }).toJSON({
      id: "agent-1",
      name: "SDR Bot",
      color: 3,
      active: true,
      isDeleted: false,
    });
    expect(dto).toEqual({
      id: "grant-1",
      client: { name: "Claude", kind: "registered", uri: null },
      agent: {
        id: "agent-1",
        name: "SDR Bot",
        color: 3,
        active: true,
        deleted: false,
      },
      createdAt: "2026-12-01T10:00:00.000Z",
      lastUsedAt: "2026-12-02T08:00:00.000Z",
    });
    expect(JSON.stringify(dto)).not.toContain("mcp_abc");
  });

  it("shows a deleted agent as deleted, and one with no row left too", () => {
    const deleted = make().toJSON({
      id: "agent-1",
      name: "SDR Bot",
      color: 3,
      active: false,
      isDeleted: true,
    });
    expect(deleted.agent).toMatchObject({ name: "SDR Bot", deleted: true });
    expect(make().toJSON(null).agent).toEqual({
      id: "agent-1",
      name: "",
      color: 0,
      active: false,
      deleted: true,
    });
  });

  it("knows when it was revoked", () => {
    expect(make().isRevoked).toBe(false);
    expect(make({ revokedAt: new Date() }).isRevoked).toBe(true);
  });
});
