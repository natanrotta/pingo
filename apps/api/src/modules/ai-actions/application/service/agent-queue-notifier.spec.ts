import { InMemoryAgentsRepository } from "@modules/ai-actions/test/in-memory-agents.repository";
import {
  mockAppConfig,
  mockLoggerProvider,
  mockMailProvider,
} from "@test/mocks";
import { AgentQueueNotifier } from "./agent-queue-notifier";

const setup = () => {
  const agents = new InMemoryAgentsRepository();
  agents.admins.push(
    { name: "Bia", email: "bia@example.com", language: "pt-BR" },
    { name: "Joe", email: "joe@example.com", language: "en" },
  );
  const agent = agents.seed({ name: "SDR" });
  const mail = mockMailProvider();
  const logger = mockLoggerProvider();
  const sut = new AgentQueueNotifier(
    agents,
    mail,
    mockAppConfig({
      FRONTEND_URL: "https://app.example.com/",
      AGENT_QUEUE_BRAKE_PER_HOUR: 10,
    }),
    logger,
  );
  return { sut, agents, agent, mail, logger };
};

describe("AgentQueueNotifier", () => {
  afterEach(() => vi.useRealTimers());

  it("tells each ADMIN in their language, with the way to the agents", async () => {
    const { sut, agent, mail } = setup();
    await sut.paused(agent, "failures", 20);
    expect(
      mail.send.mock.calls.map(([{ to, subject }]) => [to, subject]),
    ).toEqual([
      ["bia@example.com", "A fila de um agente foi pausada — Pingo"],
      ["joe@example.com", "The queue of an agent was paused — Pingo"],
    ]);
    expect(mail.send.mock.calls[0]![0].html).toContain(
      "https://app.example.com/ai-actions?tab=agents",
    );
  });

  it("tells of a loop once a day", async () => {
    vi.useFakeTimers({ now: new Date("2026-12-25T12:00:00Z") });
    const { sut, agents, agent, mail } = setup();
    await sut.loops();
    expect(mail.send).not.toHaveBeenCalled();
    agents.looping.add(agent.id);
    await sut.loops();
    await sut.loops();
    expect(mail.send).toHaveBeenCalledTimes(2);
    vi.advanceTimersByTime(24 * 60 * 60 * 1000 + 1);
    await sut.loops();
    expect(mail.send).toHaveBeenCalledTimes(4);
  });

  it("a mail that fails holds neither the next one nor the queue", async () => {
    const { sut, agent, mail, logger } = setup();
    mail.send.mockRejectedValueOnce(new RangeError("bia@example.com refused"));
    await sut.paused(agent, "gone", 20);
    expect(mail.send).toHaveBeenCalledTimes(2);
    expect(JSON.stringify(logger.error.mock.calls)).not.toContain("bia@");
  });
});
