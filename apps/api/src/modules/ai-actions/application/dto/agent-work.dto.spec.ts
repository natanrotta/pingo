import {
  AGENT_WORKS_PAGE_SIZE,
  AgentWorkParamsSchema,
  ListAgentWorksDTOSchema,
} from "./agent-work.dto";

describe("ListAgentWorksDTOSchema", () => {
  it("reads both what is open and what ended unless it is told", () => {
    expect(ListAgentWorksDTOSchema.parse({})).toEqual({
      limit: AGENT_WORKS_PAGE_SIZE,
    });
    expect(
      ListAgentWorksDTOSchema.parse({ open: "false", limit: "5", cursor: "c" }),
    ).toEqual({ open: false, limit: 5, cursor: "c" });
  });

  it.each([
    { open: "yes" },
    { limit: "0" },
    { limit: "101" },
    { cursor: "" },
    { cursor: "a".repeat(201) },
    { status: "done" },
  ])("refuses %j", (query) => {
    expect(ListAgentWorksDTOSchema.safeParse(query).success).toBe(false);
  });
});

it("both ids of a work's path are UUIDs", () => {
  const id = "2f0c9f4e-7a0f-4b57-9b3c-1c1d6c7f8a90";
  expect(AgentWorkParamsSchema.safeParse({ id, workId: id }).success).toBe(
    true,
  );
  expect(AgentWorkParamsSchema.safeParse({ id, workId: "w" }).success).toBe(
    false,
  );
});
