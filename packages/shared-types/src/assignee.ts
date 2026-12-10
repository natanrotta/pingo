import type { UserAvatarRef } from "./avatars.js";

/**
 * Who a chat or a deal is with: the account's user, an AI agent or nobody.
 * An agent keeps its name and colour after it is deleted, so what it did still
 * shows who did it.
 */
export interface UserAssigneeDTO {
  type: "user";
  id: string;
  name: string;
  /** The user's illustration of now. Absent in the copy a deal's history
   *  keeps of who it was with (`assigned`, `passed_on`). */
  avatarRef?: UserAvatarRef;
}

export interface AgentAssigneeDTO {
  type: "agent";
  id: string;
  name: string;
  /** The index of its avatar colour (0 to 8). */
  color: number;
}

export type AssigneeDTO = UserAssigneeDTO | AgentAssigneeDTO;

/** The agent of a message or of an event: enough to draw its avatar. */
export interface AgentRefDTO {
  id: string;
  name: string;
  color: number;
}

/**
 * `PUT /chats/:id/assignee` and `PUT /deals/:id/assignee` body. `user` is the
 * user of the session; `null` leaves it with nobody.
 */
export interface SetAssigneeRequestDTO {
  assignee: { type: "user" } | { type: "agent"; agentId: string } | null;
}

/** The answer of both: who it is with now. */
export interface AssigneeResponseDTO {
  assignee: AssigneeDTO | null;
}

/** The deals filter: the user's, one agent's, or the ones with nobody. */
export type AssigneeFilter = "user" | "none" | { agentId: string };
