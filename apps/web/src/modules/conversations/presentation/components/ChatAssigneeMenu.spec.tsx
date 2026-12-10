import { beforeEach, describe, expect, it, vi } from "vitest";
import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useQuery } from "@tanstack/react-query";
import { queryKeys } from "@/core/query/queryKeys";
import { makeAgent, makeChat } from "@/test/factories";
import { renderWithProviders } from "@/test/render";
import type {
  Chat,
  ChatAssigneeTarget,
} from "@/modules/conversations/domain/entities/Conversation";

const repositories = vi.hoisted(() => ({
  conversations: { setAssignee: vi.fn(), findInboxChats: vi.fn() },
  agents: { list: vi.fn() },
  aiActions: { list: vi.fn() },
}));
vi.mock("@/core/di/repositories", () => ({ repositories }));

const { ChatAgentBanner } = await import("./ChatAgentBanner");
const { ChatAssigneeMenu } = await import("./ChatAssigneeMenu");
const { conversations, agents, aiActions } = repositories;

const SDR = makeAgent({ id: "a1", name: "SDR Bot", color: 2 });
const OFF = makeAgent({ id: "a2", name: "Desligado", active: false });
const USER = { type: "user", id: "u1", name: "Natan" } as const;
const AGENT = { type: "agent", id: "a1", name: "SDR Bot", color: 2 } as const;

/** The chat as the API has it: what a read by its id answers. */
let stored: Chat;

/** The header's selector and the banner over the chat read by its id, as the
 *  open conversation has them. */
function OpenChat() {
  const { data: chat } = useQuery({
    queryKey: queryKeys.conversations.chat("c1"),
    queryFn: () => stored,
  });
  if (!chat) return null;
  return (
    <>
      <ChatAssigneeMenu chat={chat} />
      <ChatAgentBanner chat={chat} />
    </>
  );
}

const banner = () => document.querySelector('[data-cy="chat-agent-banner"]');

beforeEach(() => {
  vi.resetAllMocks();
  stored = makeChat({ id: "c1" });
  agents.list.mockResolvedValue([SDR, OFF]);
  aiActions.list.mockResolvedValue({ items: [], nextCursor: null });
  conversations.findInboxChats.mockResolvedValue([]);
  conversations.setAssignee.mockImplementation(
    (_chatId: string, target: ChatAssigneeTarget) => {
      const assignee =
        target === null ? null : target.type === "user" ? USER : AGENT;
      stored = { ...stored, assignee };
      return Promise.resolve(assignee);
    },
  );
});

describe("the assignee of an open chat", () => {
  it("says the agent passed the chat on, with its reason, and takes it", async () => {
    aiActions.list.mockResolvedValue({
      items: [{ id: "h1", agent: SDR, reason: "Cliente pediu um desconto" }],
      nextCursor: null,
    });
    renderWithProviders(<OpenChat />);

    expect(
      await screen.findByText("SDR Bot passou este chat para você"),
    ).toBeInTheDocument();
    expect(screen.getByText("Cliente pediu um desconto")).toBeInTheDocument();
    expect(aiActions.list).toHaveBeenCalledWith(
      { tab: "pending", chatId: "c1", kinds: ["handoff"], limit: 1 },
      expect.anything(),
    );

    aiActions.list.mockResolvedValue({ items: [], nextCursor: null });
    await userEvent.click(
      screen.getByRole("button", { name: "Assumir agora" }),
    );
    await waitFor(() => expect(banner()).toBeNull());
    expect(conversations.setAssignee).toHaveBeenCalledWith("c1", {
      type: "user",
    });
  });

  it("hands the chat to an active agent from the header, and says who answers it", async () => {
    renderWithProviders(<OpenChat />);
    await userEvent.click(
      await screen.findByRole("button", {
        name: "Responsável: Sem responsável",
      }),
    );
    // Only the active agents are offered.
    const option = await screen.findByRole("menuitemradio", {
      name: "SDR Bot",
    });
    expect(
      screen.queryByRole("menuitemradio", { name: "Desligado" }),
    ).not.toBeInTheDocument();
    expect(banner()).toBeNull();

    await userEvent.click(option);
    expect(conversations.setAssignee).toHaveBeenCalledWith("c1", {
      type: "agent",
      agentId: "a1",
    });
    expect(
      await screen.findByRole("button", { name: "Responsável: SDR Bot" }),
    ).toBeInTheDocument();
    expect(banner()).toHaveTextContent("SDR Bot está atendendo este chat");
  });

  it('takes the chat over with "Assumir agora", and the banner goes away', async () => {
    stored = makeChat({ id: "c1", assignee: AGENT });
    renderWithProviders(<OpenChat />);
    await userEvent.click(
      await screen.findByRole("button", { name: "Assumir agora" }),
    );
    expect(conversations.setAssignee).toHaveBeenCalledWith("c1", {
      type: "user",
    });
    await waitFor(() => expect(banner()).toBeNull());
    expect(
      screen.getByRole("button", { name: "Responsável: Você" }),
    ).toBeInTheDocument();
  });

  it("shows no banner for a chat with a person or with nobody", async () => {
    stored = makeChat({ id: "c1", assignee: USER });
    renderWithProviders(<OpenChat />);
    await screen.findByRole("button", { name: "Responsável: Você" });
    expect(banner()).toBeNull();
  });

  it("keeps who it was with when the hand-over is refused", async () => {
    stored = makeChat({ id: "c1", assignee: AGENT });
    conversations.setAssignee.mockRejectedValue(new Error("offline"));
    renderWithProviders(<OpenChat />);
    await userEvent.click(
      await screen.findByRole("button", { name: "Assumir agora" }),
    );
    await waitFor(() => expect(conversations.setAssignee).toHaveBeenCalled());
    expect(
      await screen.findByRole("button", { name: "Responsável: SDR Bot" }),
    ).toBeEnabled();
    expect(banner()).not.toBeNull();
  });
});
