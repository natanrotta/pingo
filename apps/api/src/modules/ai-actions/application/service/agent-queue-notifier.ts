import { inject, injectable } from "tsyringe";
import { DI_TOKENS } from "@core/container/tokens";
import type { Agent } from "@modules/ai-actions/domain/entity/agent.entity";
import type { IAgentsRepository } from "@modules/ai-actions/domain/repository/agents-repository.interface";
import type {
  AppConfig,
  ILoggerProvider,
  IMailProvider,
} from "@shared/provider";
import {
  type AgentQueueEmailVars,
  renderAgentQueueEmail,
} from "./agent-queue-email.template";

/** Once a day per agent: it goes on for as long as nobody stops it. */
const LOOP_NOTICE_EVERY_MS = 24 * 60 * 60 * 1000;

/** Tells the ADMINs that an agent stopped being called. A mail that does not
 *  go out is not worth holding the queue: the screen says it too. */
@injectable()
export class AgentQueueNotifier {
  constructor(
    @inject(DI_TOKENS.AgentsRepository)
    private readonly agents: IAgentsRepository,
    @inject(DI_TOKENS.MailProvider)
    private readonly mail: IMailProvider,
    @inject(DI_TOKENS.AppConfig)
    private readonly config: AppConfig,
    @inject(DI_TOKENS.LoggerProvider)
    private readonly logger: ILoggerProvider,
  ) {}

  /** System-triggered: of every agent with something the brake stopped. */
  async loops(): Promise<void> {
    const before = new Date(Date.now() - LOOP_NOTICE_EVERY_MS);
    for (const agent of await this.agents.claimLoopNotices(before)) {
      await this.send(agent, "loop", this.config.AGENT_QUEUE_BRAKE_PER_HOUR);
    }
  }

  paused(
    agent: Agent,
    reason: "failures" | "gone",
    count: number,
  ): Promise<void> {
    return this.send(agent, reason, count);
  }

  private async send(
    agent: Agent,
    reason: AgentQueueEmailVars["reason"],
    count: number,
  ): Promise<void> {
    const { accountId, id: agentId, name: agentName } = agent;
    const frontend = this.config.FRONTEND_URL.replace(/\/$/, "");
    for (const admin of await this.agents.listAdmins(accountId)) {
      const email = renderAgentQueueEmail({
        userName: admin.name,
        agentName,
        reason,
        count,
        agentsUrl: `${frontend}/ai-actions?tab=agents`,
        logoUrl: `${frontend}/pingo-icon.svg`,
        locale: admin.language,
      });
      try {
        await this.mail.send({ to: admin.email, ...email });
      } catch (error) {
        this.logger.error(
          {
            accountId,
            agentId,
            reason,
            error: error instanceof Error ? error.name : "unknown",
          },
          "the notice of an agent's queue was not e-mailed",
        );
      }
    }
  }
}
