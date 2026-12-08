import type { AgentPolicy, AgentSource } from "@pingo/shared-types";
import type { Agent } from "../entity/agent.entity";

export interface CreateAgentData {
  accountId: string;
  key: string;
  name: string;
  color: number;
  active: boolean;
  source: AgentSource;
  policy: Partial<AgentPolicy>;
  responseWebhookUrl: string | null;
}

export interface UpdateAgentData {
  name?: string;
  color?: number;
  active?: boolean;
  policy?: Partial<AgentPolicy>;
  responseWebhookUrl?: string | null;
  /** Sealed. `null` clears it. */
  responseWebhookSecret?: string | null;
}

/** Every method is scoped by the account (R1) and, unless it says otherwise,
 *  sees only the agents that were not deleted. */
export interface IAgentsRepository {
  /** Oldest first: the order they were created in. */
  list(accountId: string): Promise<Agent[]>;
  count(accountId: string): Promise<number>;
  findById(accountId: string, id: string): Promise<Agent | null>;
  findByKey(accountId: string, key: string): Promise<Agent | null>;
  /** The deleted ones too: the history keeps their name and colour. */
  findManyByIds(accountId: string, ids: string[]): Promise<Agent[]>;
  /** Fails with a conflict when a live agent of the account has the key. */
  create(data: CreateAgentData): Promise<Agent>;
  update(
    accountId: string,
    id: string,
    data: UpdateAgentData,
  ): Promise<Agent | null>;
  /** The sealed secret that signs `action.decided`, or null. */
  findWebhookSecret(accountId: string, id: string): Promise<string | null>;
  /** False when there was no such agent. */
  softDelete(accountId: string, id: string): Promise<boolean>;
}
