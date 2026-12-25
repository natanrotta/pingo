import { vi } from "vitest";
import type { ActionDecidedNotifier } from "@modules/ai-actions/application/service/action-decided-notifier";
import type { ActionRunQueue } from "@modules/ai-actions/application/service/action-run-queue";
import type { ActionNoticeService } from "@modules/ai-actions/application/service/action-notice.service";
import { NoticeMessageBuilder } from "@modules/ai-actions/application/service/notice-message.builder";
import { AgentStatsService } from "@modules/ai-actions/application/service/agent-stats.service";
import {
  AssumeHandoffUseCase,
  CancelAgentRequestsUseCase,
  CancelAiActionUseCase,
  CloseHandoffsUseCase,
  DecideAiActionUseCase,
  GetAiActionUseCase,
  GetAiSummaryUseCase,
  ListAiActionsUseCase,
  OpenHandoffUseCase,
  ResolveInterruptedActionUseCase,
  ReturnHandoffUseCase,
  RunAgentActionUseCase,
  FindWorkCallUseCase,
  RunApprovedActionUseCase,
  SweepAiActionsUseCase,
} from "@modules/ai-actions/application/use-case/actions";
import type { AiActionRef } from "@modules/ai-actions/domain/repository/ai-actions-repository.interface";
import { mockAppConfig, mockLoggerProvider } from "@test/mocks";
import { makeAgent } from "./agent.factory";
import { FakeNoticeChannel } from "./fake-notice.channel";
import { FakeAgentWorkGateway } from "./fake-agent-work.gateway";
import { InMemoryAgentsRepository } from "./in-memory-agents.repository";
import { mockAgentWorksRepository } from "./mock-agent-works.repository";
import { InMemoryAiActionsRepository } from "./in-memory-ai-actions.repository";

export const ACCOUNT = "account-1";

/** Every use case of the actions over the same in-memory history and work. */
export const setupActions = () => {
  const actions = new InMemoryAiActionsRepository();
  const work = new FakeAgentWorkGateway();
  // The deal the calls here are about: only its agent writes in it.
  work.deals.set("deal-1", { type: "agent", agentId: makeAgent().id });
  // The queue: what a call names as its work.
  const works = mockAgentWorksRepository();
  const logger = mockLoggerProvider();
  const close = new CloseHandoffsUseCase(actions, logger);
  // Asked for, never sent here: the notice job has its own spec.
  const noticed = vi.fn(async () => undefined);
  const notices = { notify: noticed } as unknown as ActionNoticeService;
  const channel = new FakeNoticeChannel();
  const builder = new NoticeMessageBuilder(mockAppConfig());
  // The agent every call here comes from (`makeAgent()`).
  const agents = new InMemoryAgentsRepository();
  agents.seed({ id: makeAgent().id, accountId: ACCOUNT });
  // What is asked of the queue: a run is done when the spec does it.
  const asked = vi.fn(async (_run: AiActionRef) => undefined);
  const runs = { ask: asked } as unknown as ActionRunQueue;
  const told = vi.fn(async () => undefined);
  const notifier = { notify: told } as unknown as ActionDecidedNotifier;
  const runApproved = vi.fn(async () => ({ id: "message-1" }) as unknown);
  return {
    actions,
    agents,
    work,
    works,
    findWorkCall: new FindWorkCallUseCase(works, actions),
    asked,
    runs,
    told,
    notifier,
    runApproved,
    noticed,
    notices,
    channel,
    builder,
    stats: new AgentStatsService(actions, work),
    run: new RunAgentActionUseCase(actions, work, logger, notices),
    handoff: new OpenHandoffUseCase(actions, work, logger, notices),
    close,
    assume: new AssumeHandoffUseCase(actions, work, close),
    returnHandoff: new ReturnHandoffUseCase(actions, agents),
    decide: new DecideAiActionUseCase(actions, work, runs, notifier, logger),
    execute: new RunApprovedActionUseCase(
      actions,
      agents,
      work,
      { runApproved },
      notices,
      notifier,
      logger,
    ),
    resolve: new ResolveInterruptedActionUseCase(
      actions,
      runs,
      notifier,
      logger,
    ),
    cancel: new CancelAiActionUseCase(actions, logger),
    cancelRequests: new CancelAgentRequestsUseCase(actions, logger),
    sweep: new SweepAiActionsUseCase(actions, runs, notifier, notices, logger),
    list: new ListAiActionsUseCase(actions),
    get: new GetAiActionUseCase(actions, channel, builder, works),
    summary: new GetAiSummaryUseCase(actions),
  };
};

/** A write an agent asks for: a message in `chat-1`. */
export const agentCall = (overrides: Record<string, unknown> = {}) => ({
  accountId: ACCOUNT,
  agent: makeAgent(),
  tokenId: "token-1",
  kind: "send_message" as const,
  args: { chat_id: "chat-1", text: "Olá" },
  describe: async () => ({
    title: "Enviar mensagem",
    chatId: "chat-1",
    target: { type: "chat" as const, label: "Ana" },
  }),
  execute: vi.fn(async () => ({ id: "message-1" })),
  ...overrides,
});

/** An agent passing `chat-1` on to the user. */
export const agentHandoff = (overrides: Record<string, unknown> = {}) => ({
  accountId: ACCOUNT,
  agent: makeAgent(),
  tokenId: null,
  description: { title: "Repasse do chat", chatId: "chat-1" },
  reason: "Pediu um humano",
  args: { chat_id: "chat-1" },
  ...overrides,
});
