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
  runApproved(call: ApprovedActionCall): Promise<unknown> {
    return runApprovedAction(AGENT_ACTIONS, call);
  }
}
