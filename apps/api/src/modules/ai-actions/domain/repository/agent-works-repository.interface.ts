import type {
  AgentQueueMessage,
  AgentAttemptDTO,
  AgentExecutionsDTO,
  AgentWorkStop,
  PlatformFeature,
} from "@pingo/shared-types";
import type { AgentWork } from "../entity/agent-work.entity";
import type {
  AgentQueueState,
  DispatchPlan,
  WaitingWork,
} from "../value-object/agent-dispatch";

/** The queue of one agent of the account. */
export interface AgentQueueRef {
  accountId: string;
  agentId: string;
}

export interface AgentWorkFilter {
  /** Only what waits or is with the agent; or only what ended. */
  open?: boolean;
  cursor?: { createdAt: Date; id: string };
  limit: number;
  /** Of who reads, when it does not read everything: the names and the events
   *  of the others are left out. */
  modules?: readonly PlatformFeature[];
}

/** How a work that was in the line of the webhook ended there. */
export type WorkOutcome =
  | { state: "done" }
  /** The agent has it until then, and says when it finished. */
  | { state: "delivered"; expiresAt: Date }
  | { state: "failed"; error: string }
  /** There is nowhere to send it any more: it waits for the agent. */
  | { state: "queued" };

/** How its delivery ended, when it ended. */
export interface DeliveryFailure {
  /** `NO_URL`, or what went wrong. */
  error: string;
  statusCode: number | null;
}

/** A work whose delivery is over, and that nobody was told of. */
export interface UnsettledWork extends AgentQueueRef {
  cycle: number;
  dispatchId: string | null;
  workId: string;
  attempts: number;
  /** Null: it was accepted. */
  failure: DeliveryFailure | null;
}

/** The queues of the agents. What gathers the works is the relay of the
 *  account's events (`core/database/gather-agent-work.ts`). */
export interface IAgentWorksRepository {
  /** The newest first. */
  list(
    queue: AgentQueueRef,
    filter: AgentWorkFilter,
  ): Promise<{ items: AgentWork[]; hasMore: boolean }>;
  /** With `modules`, only what they read of it, as in the list. */
  findById(
    queue: AgentQueueRef,
    id: string,
    modules?: readonly PlatformFeature[],
  ): Promise<AgentWork | null>;
  count(queue: AgentQueueRef): Promise<{ waiting: number; withAgent: number }>;
  /** The first events of a work, by id. */
  eventIds(queue: AgentQueueRef, id: string): Promise<string[]>;

  eventPage(
    queue: AgentQueueRef,
    workId: string,
    after: number,
    limit: number,
    modules?: readonly PlatformFeature[],
  ): Promise<{
    ids: string[];
    nextAfter: number | null;
    incomplete: boolean;
    /** Number of visible rows after the cursor plus links no longer available. */
    remaining: number;
  } | null>;
  executions(
    queue: AgentQueueRef,
    workId: string,
    limit: number,
    cursor?: { at: Date; id: string },
  ): Promise<AgentExecutionsDTO["items"] | null>;
  attempts(
    queue: AgentQueueRef,
    workId: string,
    limit: number,
    cursor?: { at: Date; id: string },
  ): Promise<AgentAttemptDTO[] | null>;

  /** The answer to a request, once; false when it is there already. */
  addAnswer(queue: AgentQueueRef, actionId: string): Promise<boolean>;
  /** What `modules` read of the queue (without it, those of the account). Null
   *  when the agent takes nothing: off, paused, or a module off. */
  state(
    queue: AgentQueueRef,
    now: Date,
    modules?: readonly PlatformFeature[],
  ): Promise<AgentQueueState | null>;
  hold(queue: AgentQueueRef, held: DispatchPlan["hold"]): Promise<void>;
  /** Puts it in the line of the webhook, body and all. False when it changed
   *  since it was read, or when the agent has another of the subject. */
  send(
    queue: AgentQueueRef,
    work: WaitingWork,
    message: AgentQueueMessage,
  ): Promise<boolean>;
  /** Gives it to the agent that asked, until `expiresAt`. */
  take(
    queue: AgentQueueRef,
    work: WaitingWork,
    expiresAt: Date,
  ): Promise<boolean>;
  /** False when it was not in the line any more: finished, or discarded. */
  settle(
    queue: AgentQueueRef,
    id: string,
    outcome: WorkOutcome,
    attempts: number,
    policy: {
      cycle: number;
      dispatchId: string | null;
      gone: boolean;
      max: number;
    },
  ): Promise<boolean | "gone" | "failures">;
  /** Even late, when it is back in the queue. One that is done takes only the
   *  summary it does not have. False when there was nothing to change. */
  finish(
    queue: AgentQueueRef,
    id: string,
    summary: string | null,
  ): Promise<boolean>;
  /** False when it is not one that can go again. */
  resend(queue: AgentQueueRef, id: string): Promise<boolean>;
  /** Everything the agent was not given yet. */
  discard(queue: AgentQueueRef, why: AgentWorkStop): Promise<void>;

  // ── System-triggered; with a queue, only that one ──────────────────────
  /** What the agent had for too long: without its word, or back in line. */
  expire(now: Date, queue?: AgentQueueRef): Promise<void>;
  /** What nobody will take: the agent does not work now, or a week passed. */
  discardStale(now: Date): Promise<void>;
  /** What the line of the webhook left behind before this moment: the process
   *  died after it, or it was one that does not know the queue. */
  listUnsettled(
    before: Date,
    limit: number,
    afterId?: string,
  ): Promise<UnsettledWork[]>;
  /** The agents with a URL and something due. */
  withWork(
    now: Date,
    limit: number,
    after?: AgentQueueRef,
  ): Promise<AgentQueueRef[]>;
}
