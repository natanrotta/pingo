import type {
  AgentHears,
  AgentPolicy,
  AgentReachDTO,
  AgentSource,
  PlatformFeature,
} from "@pingo/shared-types";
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
  hears?: Partial<AgentHears> | undefined;
  reach?: AgentReachDTO | undefined;
  confirmsDone?: boolean | undefined;
}

/** Who is told when something of an agent stops. */
export interface AccountAdmin {
  name: string;
  email: string;
  language: string;
}

export interface UpdateAgentData {
  name?: string;
  color?: number;
  active?: boolean;
  policy?: Partial<AgentPolicy>;
  responseWebhookUrl?: string | null;
  /** Sealed. `null` clears it. With a new one, what waits for a new attempt
   *  goes at once. */
  responseWebhookSecret?: string | null;
  hears?: Partial<AgentHears>;
  reach?: AgentReachDTO;
  /** Resumed, like turned on, it hears only what happens from now on. */
  queuePaused?: boolean;
  confirmsDone?: boolean;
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
    operatorId?: string,
  ): Promise<Agent | null>;
  /** A single read so a URL rotation cannot mix two destinations. */
  findWebhookDestination(
    accountId: string,
    id: string,
  ): Promise<{ url: string; sealedSecret: string } | null>;
  /** False when there was no such agent. */
  softDelete(accountId: string, id: string): Promise<boolean>;
  /** The count of works given up in a row starts over. */
  recordAccepted(accountId: string, id: string): Promise<void>;
  /** Why it paused the queue now; null when it did not. */
  recordDead(
    accountId: string,
    id: string,
    stop: { gone: boolean; max: number },
  ): Promise<"failures" | "gone" | null>;
  listAdmins(accountId: string): Promise<AccountAdmin[]>;
  /** System-triggered. The agents of these accounts whose queue takes works,
   *  where all of these modules are on. */
  listTakingWorkInternal(
    accountIds: string[],
    modules: readonly PlatformFeature[],
  ): Promise<Agent[]>;
  /** System-triggered. The agents with something the brake stopped, of which
   *  nobody was told since `before`: each goes to one caller. */
  claimLoopNotices(before: Date): Promise<Agent[]>;
}
