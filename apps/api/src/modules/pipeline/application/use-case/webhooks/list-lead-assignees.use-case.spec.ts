import { fakeLeadAssignees } from "@modules/pipeline/test/fake-lead-assignees";
import { ListLeadAssigneesUseCase } from "./list-lead-assignees.use-case";

it("lists whom the account's webhooks can give their leads to", async () => {
  const sdr = { type: "agent" as const, id: "ag-1", name: "SDR", color: 1 };
  const assignees = fakeLeadAssignees([sdr]);
  const sut = new ListLeadAssigneesUseCase(assignees);
  expect(await sut.execute("a")).toEqual({ assignees: [sdr] });
  expect(assignees.list).toHaveBeenCalledWith("a");
});
