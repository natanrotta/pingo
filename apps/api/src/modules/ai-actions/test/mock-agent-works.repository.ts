import { PLATFORM_FEATURES } from "@pingo/shared-types";
import type { AgentQueuePlan } from "@modules/ai-actions/application/service/agent-queue-planner";
import { AgentWork } from "@modules/ai-actions/domain/entity/agent-work.entity";
import type { IAgentQueueJobs } from "@modules/ai-actions/domain/provider/agent-queue-jobs.interface";
import type { IAgentWorksRepository } from "@modules/ai-actions/domain/repository/agent-works-repository.interface";
import type {
  AgentQueueState,
  WaitingWork,
} from "@modules/ai-actions/domain/value-object/agent-dispatch";

/** What a queue gives and to whom lives in SQL, so specs only script its
 *  answers. */
export const mockAgentWorksRepository = () => ({
  list: vi
    .fn<IAgentWorksRepository["list"]>()
    .mockResolvedValue({ items: [], hasMore: false }),
  findById: vi.fn<IAgentWorksRepository["findById"]>().mockResolvedValue(null),
  count: vi
    .fn<IAgentWorksRepository["count"]>()
    .mockResolvedValue({ waiting: 0, withAgent: 0 }),
  eventIds: vi.fn<IAgentWorksRepository["eventIds"]>().mockResolvedValue([]),
  eventPage: vi
    .fn<IAgentWorksRepository["eventPage"]>()
    .mockResolvedValue(null),
  executions: vi
    .fn<IAgentWorksRepository["executions"]>()
    .mockResolvedValue(null),
  attempts: vi.fn<IAgentWorksRepository["attempts"]>().mockResolvedValue(null),
  addAnswer: vi
    .fn<IAgentWorksRepository["addAnswer"]>()
    .mockResolvedValue(true),
  state: vi.fn<IAgentWorksRepository["state"]>().mockResolvedValue(null),
  hold: vi.fn<IAgentWorksRepository["hold"]>().mockResolvedValue(undefined),
  send: vi.fn<IAgentWorksRepository["send"]>().mockResolvedValue(true),
  take: vi.fn<IAgentWorksRepository["take"]>().mockResolvedValue(true),
  settle: vi.fn<IAgentWorksRepository["settle"]>().mockResolvedValue(true),
  finish: vi.fn<IAgentWorksRepository["finish"]>().mockResolvedValue(true),
  resend: vi.fn<IAgentWorksRepository["resend"]>().mockResolvedValue(true),
  discard: vi
    .fn<IAgentWorksRepository["discard"]>()
    .mockResolvedValue(undefined),
  expire: vi.fn<IAgentWorksRepository["expire"]>().mockResolvedValue(undefined),
  discardStale: vi
    .fn<IAgentWorksRepository["discardStale"]>()
    .mockResolvedValue(undefined),
  listUnsettled: vi
    .fn<IAgentWorksRepository["listUnsettled"]>()
    .mockResolvedValue([]),
  withWork: vi.fn<IAgentWorksRepository["withWork"]>().mockResolvedValue([]),
});

/** A work the agent has. */
export const givenWork = (id: string): AgentWork =>
  new AgentWork({
    id,
    subject: { type: "deal", id: "deal-1" },
    label: "Ana",
    state: "delivered",
    events: [],
    eventTypes: ["deal.won"],
    eventCount: 1,
    dueAt: new Date("2026-12-25T12:00:00Z"),
    attempts: 1,
    error: null,
    summary: null,
    actions: [],
    createdAt: new Date("2026-12-25T12:00:00Z"),
    deliveredAt: new Date("2026-12-25T12:00:00Z"),
    finishedAt: null,
  });

export const mockAgentQueueJobs = () => ({
  dispatch: vi.fn<IAgentQueueJobs["dispatch"]>().mockResolvedValue(undefined),
});

export const waitingWork = (
  id: string,
  overrides: Partial<WaitingWork> = {},
): WaitingWork => ({
  id,
  subject: { type: "deal", id: `deal-of-${id}` },
  isClosed: false,
  eventCount: 1,
  eventTypes: ["deal.won"],
  ...overrides,
});

export const queueState = (
  due: WaitingWork[],
  overrides: Partial<AgentQueueState> = {},
): AgentQueueState => ({
  modules: PLATFORM_FEATURES,
  due,
  nextDueAt: null,
  out: [],
  given: [],
  ...overrides,
});

export const queuePlan = (
  give: WaitingWork[],
  overrides: Partial<AgentQueuePlan> = {},
): AgentQueuePlan => ({
  modules: PLATFORM_FEATURES,
  give,
  hold: [],
  nextAt: null,
  ...overrides,
});
