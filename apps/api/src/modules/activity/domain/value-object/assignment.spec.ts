import type { AssigneeDTO } from "@pingo/shared-types";
import { agentOrigin, userOrigin } from "./actor";
import { assignedPayload, assigneeTarget } from "./assignment";

const ana: AssigneeDTO = {
  type: "user",
  id: "u1",
  name: "Ana",
  avatarRef: "user-12",
};
const sdr: AssigneeDTO = { type: "agent", id: "ag", name: "SDR", color: 3 };

describe("assignment", () => {
  it("reads the target of who has it", () => {
    expect(assigneeTarget(ana)).toEqual({ type: "user", userId: "u1" });
    expect(assigneeTarget(sdr)).toEqual({ type: "agent", agentId: "ag" });
    expect(assigneeTarget(null)).toBeNull();
  });

  it("keeps the names of the moment, without the illustration", () => {
    expect(assignedPayload(null, ana, sdr)).toEqual({
      to: { type: "user", id: "u1", name: "Ana" },
      from: sdr,
      taken: false,
    });
  });

  it("is `taken` only when the author is who it went to", () => {
    const taken = (
      actor: Parameters<typeof assignedPayload>[0],
      to: AssigneeDTO | null,
    ) => assignedPayload(actor, to, null).taken;
    expect(taken(userOrigin("u1").actor, ana)).toBe(true);
    expect(taken(agentOrigin("ag").actor, sdr)).toBe(true);
    expect(taken(userOrigin("u1").actor, sdr)).toBe(false);
    expect(taken(userOrigin("u1").actor, null)).toBe(false);
  });
});
