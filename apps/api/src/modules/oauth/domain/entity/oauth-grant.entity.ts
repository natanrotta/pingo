import type { OAuthClientKind, OAuthGrantDTO } from "@pingo/shared-types";

export interface OAuthGrantProps {
  id: string;
  accountId: string;
  userId: string;
  /** The one agent this authorization connects as. */
  agentId: string;
  /** The MCP URL its tokens are for (their audience). */
  resource: string;
  client: {
    clientId: string;
    name: string;
    kind: OAuthClientKind;
    uri: string | null;
  };
  createdAt: Date;
  lastUsedAt: Date | null;
  revokedAt: Date | null;
}

/** What the list needs to know about the agent of a grant. */
export interface GrantAgent {
  id: string;
  name: string;
  color: number;
  active: boolean;
  isDeleted: boolean;
}

/** An authorization a user gave a client. Its tokens are never loaded with
 *  it: only their hashes exist (R22). */
export class OAuthGrant {
  constructor(private readonly props: OAuthGrantProps) {}

  get id(): string {
    return this.props.id;
  }

  get accountId(): string {
    return this.props.accountId;
  }

  get userId(): string {
    return this.props.userId;
  }

  get agentId(): string {
    return this.props.agentId;
  }

  get resource(): string {
    return this.props.resource;
  }

  get clientId(): string {
    return this.props.client.clientId;
  }

  get isRevoked(): boolean {
    return this.props.revokedAt !== null;
  }

  /** A grant whose agent row is gone for good shows it as deleted. */
  public toJSON(agent: GrantAgent | null): OAuthGrantDTO {
    const { client } = this.props;
    return {
      id: this.id,
      client: { name: client.name, kind: client.kind, uri: client.uri },
      agent: {
        id: this.agentId,
        name: agent?.name ?? "",
        color: agent?.color ?? 0,
        active: agent?.active ?? false,
        deleted: agent?.isDeleted ?? true,
      },
      createdAt: this.props.createdAt.toISOString(),
      lastUsedAt: this.props.lastUsedAt?.toISOString() ?? null,
    };
  }
}
