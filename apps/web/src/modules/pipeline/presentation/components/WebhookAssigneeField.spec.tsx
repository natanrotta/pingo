import { beforeEach, describe, expect, it, vi } from "vitest";
import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { AssigneeDTO } from "@pingo/shared-types";
import type { PipelineWebhook } from "@/modules/pipeline/domain/entities/Pipeline";
import { renderWithProviders } from "@/test/render";

const repositories = vi.hoisted(() => ({
  pipeline: {
    listWebhookAssignees: vi.fn(),
    setWebhookAssignee: vi.fn(),
  },
}));
vi.mock("@/core/di/repositories", () => ({ repositories }));

const { WebhookAssigneeField } = await import("./WebhookAssigneeField");
const { pipeline } = repositories;

const sofia: AssigneeDTO = {
  type: "agent",
  id: "a1",
  name: "Sofia",
  color: 2,
};
const ana: AssigneeDTO = { type: "user", id: "u2", name: "Ana" };

const webhook: PipelineWebhook = {
  id: "w1",
  pipelineId: "p1",
  publicId: "wh_1",
  name: "Site",
  mode: "CONTACT_AND_DEAL",
  stageId: "s1",
  fields: [{ key: "telefone", field: "phone" }],
  contactTagIds: [],
  dealTagIds: [],
  reuseContact: true,
  isActive: true,
  assignee: null,
  isAssigneeAvailable: true,
  token: null,
  receivedCount: 0,
  lastReceivedAt: null,
  createdAt: "2026-12-01T10:00:00.000Z",
  updatedAt: "2026-12-01T10:00:00.000Z",
};

const render = (over: Partial<PipelineWebhook> = {}, canChoose = true) =>
  renderWithProviders(
    <WebhookAssigneeField
      webhook={{ ...webhook, ...over }}
      canChoose={canChoose}
    />,
  );
const open = async () =>
  userEvent.click(
    screen.getByRole("button", { name: "Responsável pelo lead" }),
  );

beforeEach(() => {
  vi.resetAllMocks();
  pipeline.listWebhookAssignees.mockResolvedValue([sofia, ana]);
  pipeline.setWebhookAssignee.mockResolvedValue(webhook);
});

describe("WebhookAssigneeField", () => {
  it.each([
    ["Sofia", { type: "agent", agentId: "a1" }],
    ["Ana", { type: "user", userId: "u2" }],
  ])("gives the leads to %s", async (name, assignee) => {
    render();
    await open();
    await userEvent.click(await screen.findByRole("option", { name }));
    await waitFor(() =>
      expect(pipeline.setWebhookAssignee).toHaveBeenCalledWith("w1", assignee),
    );
  });

  it("leaves the leads with nobody", async () => {
    render({ assignee: sofia });
    await open();
    await userEvent.click(
      await screen.findByRole("option", { name: "Ninguém" }),
    );
    await waitFor(() =>
      expect(pipeline.setWebhookAssignee).toHaveBeenCalledWith("w1", null),
    );
  });

  it("saves nothing when the choice is the same", async () => {
    render({ assignee: sofia });
    await open();
    await userEvent.click(await screen.findByRole("option", { name: "Sofia" }));
    expect(pipeline.setWebhookAssignee).not.toHaveBeenCalled();
  });

  it("warns that the one chosen can no longer get the leads", () => {
    render({ assignee: sofia, isAssigneeAvailable: false });
    expect(screen.getByRole("alert")).toHaveTextContent(
      "Os leads estão entrando sem responsável.",
    );
  });

  it("says what it means when the webhook makes only the contact", () => {
    render({ mode: "CONTACT", stageId: null, assignee: sofia });
    expect(
      screen.getByText(/Se for um agente, ele é avisado/),
    ).toBeInTheDocument();
  });

  it("only shows who it is to a member, and does not read the choices", () => {
    render({ assignee: ana }, false);
    expect(screen.getByText("Ana")).toBeInTheDocument();
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
    expect(pipeline.listWebhookAssignees).not.toHaveBeenCalled();
  });
});
