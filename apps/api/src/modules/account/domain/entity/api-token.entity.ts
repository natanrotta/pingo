import type { ApiTokenAgentAccess, ApiTokenDTO } from "@pingo/shared-types";

export interface ApiTokenProps {
  id: string;
  accountId: string;
  name: string;
  agentAccess: ApiTokenAgentAccess;
  /** The agents it may connect as, when `selected`. */
  agentIds: string[];
  /** Display-safe fragment (`pgo_…` + last chars) — never the secret. */
  tokenPrefix: string;
  lastUsedAt: Date | null;
  createdAt: Date;
}

/** A credential of `/api/v1` and `/api/mcp`. Neither the token nor its hash is
 *  ever loaded back (R22). */
export class ApiToken {
  constructor(private readonly props: ApiTokenProps) {}

  get id(): string {
    return this.props.id;
  }

  /** Who a request made with this token is. */
  get access(): ApiAccess {
    return {
      tokenId: this.id,
      accountId: this.props.accountId,
      agentAccess: this.props.agentAccess,
      agentIds: this.props.agentIds,
    };
  }

  public toJSON(): ApiTokenDTO {
    return {
      id: this.id,
      name: this.props.name,
      agentAccess: this.props.agentAccess,
      agentIds: this.props.agentIds,
      prefix: this.props.tokenPrefix,
      createdAt: this.props.createdAt.toISOString(),
      lastUsedAt: this.props.lastUsedAt?.toISOString() ?? null,
    };
  }
}

/** The authenticated context of a token request. A token only authenticates:
 *  what an agent may do is the agent's policy. */
export interface ApiAccess {
  features?: import("@pingo/shared-types").PlatformFeature[];
  tokenId: string;
  accountId: string;
  agentAccess: ApiTokenAgentAccess;
  agentIds: string[];
}

export const canUseAgent = (access: ApiAccess, agentId: string): boolean =>
  access.agentAccess === "all" || access.agentIds.includes(agentId);
