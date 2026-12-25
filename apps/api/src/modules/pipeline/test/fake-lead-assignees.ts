import { vi } from "vitest";
import type { AssigneeDTO } from "@pingo/shared-types";
import type { ILeadAssigneesRepository } from "@modules/pipeline/domain/repository/lead-assignees-repository.interface";

/** Everybody can get leads, until a spec says otherwise. */
export const fakeLeadAssignees = (list: AssigneeDTO[] = []) => ({
  list: vi.fn<ILeadAssigneesRepository["list"]>(async () => list),
  isAvailable: vi.fn<ILeadAssigneesRepository["isAvailable"]>(async () => true),
});
