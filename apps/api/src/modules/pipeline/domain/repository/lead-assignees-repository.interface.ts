import type { AssigneeDTO } from "@pingo/shared-types";
import type { AssigneeTarget } from "@modules/activity/domain/value-object/actor";

/** Whom an inbound webhook can give its leads to. */
export interface ILeadAssigneesRepository {
  /** The active agents, then the members who can sign in, each by name. */
  list(accountId: string): Promise<AssigneeDTO[]>;
  /** An agent that is on, or a member who can sign in. */
  isAvailable(
    accountId: string,
    target: NonNullable<AssigneeTarget>,
  ): Promise<boolean>;
}
