import { prisma } from "@core/database/prisma/prisma-client";
import { allowsTool } from "../../application/service/tool-features";
import { injectable } from "tsyringe";
import type {
  ApprovedActionCall,
  IAgentActionCatalog,
} from "@modules/ai-actions/domain/provider/agent-action-catalog.interface";
import { AGENT_ACTIONS } from "@modules/public-api/application/action";
import { runApprovedAction } from "@modules/public-api/application/action/agent-action";

/** The catalog of Ações da IA, over the actions the MCP serves. */
@injectable()
export class AgentActionCatalog implements IAgentActionCatalog {
  async runApproved(call: ApprovedActionCall): Promise<unknown> {
    const features = await prisma.account_feature.findMany({
      where: { account_id: call.accountId, account: { deleted_at: null } },
      select: { key: true },
    });
    const keys = features.map((f) => f.key);
    return runApprovedAction(
      AGENT_ACTIONS.filter((a) => allowsTool(keys, a.name, false)),
      call,
    );
  }
}
