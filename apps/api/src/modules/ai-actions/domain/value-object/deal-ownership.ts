import type { AiActionKind } from "@pingo/shared-types";

/** Whether an action about a deal is only for the agent that has it. Taking
 *  one that is with nobody is the way in. */
export const needsOwnDeal = (kind: AiActionKind): boolean =>
  kind !== "claim_deal";
