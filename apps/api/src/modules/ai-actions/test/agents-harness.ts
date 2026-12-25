import { AgentStatsService } from "@modules/ai-actions/application/service/agent-stats.service";
import { CancelAgentRequestsUseCase } from "@modules/ai-actions/application/use-case/actions";
import {
  CreateAgentUseCase,
  DeleteAgentUseCase,
  ListAgentsUseCase,
  UpdateAgentUseCase,
} from "@modules/ai-actions/application/use-case/agents";
import { fakeContentCipher, mockLoggerProvider } from "@test/mocks";
import { FakeAgentWorkGateway } from "./fake-agent-work.gateway";
import { InMemoryAgentsRepository } from "./in-memory-agents.repository";
import { InMemoryAiActionsRepository } from "./in-memory-ai-actions.repository";
import { mockAgentWorksRepository } from "./mock-agent-works.repository";

/** The agents' use cases over the same in-memory agents, history and work. */
export const setupAgents = () => {
  const agents = new InMemoryAgentsRepository();
  const cipher = fakeContentCipher();
  const logger = mockLoggerProvider();
  const actions = new InMemoryAiActionsRepository();
  const work = new FakeAgentWorkGateway();
  const works = mockAgentWorksRepository();
  const stats = new AgentStatsService(actions, work);
  const requests = new CancelAgentRequestsUseCase(actions, logger);
  return {
    agents,
    cipher,
    actions,
    work,
    works,
    list: new ListAgentsUseCase(agents, stats),
    create: new CreateAgentUseCase(agents, cipher, logger),
    update: new UpdateAgentUseCase(
      agents,
      works,
      stats,
      requests,
      cipher,
      logger,
    ),
    remove: new DeleteAgentUseCase(agents, work, works, requests, logger),
  };
};

export const who = { accountId: "a", userId: "u" };

/** What the dashboard sends to create an agent. */
export const freshAgent = {
  ...who,
  name: "SDR Bot",
  color: 1,
  active: true,
  policy: {},
  responseWebhookUrl: null,
};

/** A request of the agent that waits for the user. */
export const seedRequest = async (
  actions: InMemoryAiActionsRepository,
  agentId: string,
  status: "pending" | "handoff_open" = "pending",
): Promise<string> => {
  const created = await actions.create({
    accountId: who.accountId,
    agentId,
    tokenId: null,
    kind: status === "pending" ? "send_message" : "handoff",
    mode: status === "pending" ? "approval" : "handoff",
    status,
    title: "Enviar mensagem",
    args: {},
    code: "AB23",
  });
  return created!.id;
};
