import type { DependencyContainer } from "tsyringe";
import { DI_TOKENS } from "@core/container/tokens";
import type { IAgentActionCatalog } from "@modules/ai-actions/domain/provider/agent-action-catalog.interface";
import type { IAgentWorkGateway } from "@modules/ai-actions/domain/provider/agent-work-gateway.interface";
import type { INoticeChannel } from "@modules/ai-actions/domain/provider/notice-channel.interface";
import { AgentActionCatalog } from "@modules/public-api/infrastructure/provider/agent-action.catalog";
import { AgentWorkGateway } from "@modules/public-api/infrastructure/provider/agent-work.gateway";
import { NoticeChannel } from "@modules/public-api/infrastructure/provider/notice.channel";

/** DI wiring of the public API: what Ações da IA reaches through its ports. */
export function registerPublicApiModule(container: DependencyContainer): void {
  container.registerSingleton<IAgentWorkGateway>(
    DI_TOKENS.AgentWorkGateway,
    AgentWorkGateway,
  );
  container.registerSingleton<IAgentActionCatalog>(
    DI_TOKENS.AgentActionCatalog,
    AgentActionCatalog,
  );
  container.registerSingleton<INoticeChannel>(
    DI_TOKENS.NoticeChannel,
    NoticeChannel,
  );
}
