import { beforeEach, describe, expect, it, vi } from "vitest";
import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { AssigneeDTO } from "@pingo/shared-types";
import { renderWithProviders } from "@/test/render";
import { AssigneeMenu } from "./AssigneeMenu";

const SDR = { id: "a1", name: "SDR Bot", color: 2 };
const SUPORTE = { id: "a2", name: "Suporte", color: 4 };
const onChange = vi.fn();

const render = (value: AssigneeDTO | null, agents = [SDR, SUPORTE]) =>
  renderWithProviders(
    <AssigneeMenu value={value} agents={agents} onChange={onChange} />,
  );
const open = (name: string) =>
  userEvent.click(screen.getByRole("button", { name }));
const pick = async (name: string) =>
  userEvent.click(await screen.findByRole("menuitemradio", { name }));

beforeEach(() => {
  vi.clearAllMocks();
});

describe("AssigneeMenu", () => {
  it("says nobody has it, and hands it to an agent", async () => {
    render(null);
    await open("Responsável: Sem responsável");
    await pick("SDR Bot");
    expect(onChange).toHaveBeenCalledWith({ type: "agent", agentId: "a1" });
  });

  it("hands it to the user of the session, or to nobody", async () => {
    render({ type: "agent", ...SDR });
    const button = screen.getByRole("button", { name: "Responsável: SDR Bot" });
    expect(button).toHaveTextContent("SDR Bot");
    await userEvent.click(button);
    await pick("Você");
    expect(onChange).toHaveBeenLastCalledWith({ type: "user" });

    await userEvent.click(button);
    await pick("Sem responsável");
    expect(onChange).toHaveBeenLastCalledWith(null);
  });

  it("draws you with the session's illustration, on the button and in the list", async () => {
    renderWithProviders(
      <AssigneeMenu
        value={{
          type: "user",
          id: "u1",
          name: "Natan",
          avatarRef: "user-04",
        }}
        agents={[SDR]}
        userAvatarRef="user-19"
        onChange={onChange}
      />,
    );
    const drawn = (within: Element) =>
      within
        .querySelector('[data-cy="user-avatar"][data-avatar-ref]')
        ?.getAttribute("data-avatar-ref");
    const button = screen.getByRole("button", { name: "Responsável: Você" });
    // The session's is the newest: it wins over the copy the chat carries.
    expect(drawn(button)).toContain("user-19");
    await userEvent.click(button);
    expect(
      drawn(await screen.findByRole("menuitemradio", { name: "Você" })),
    ).toContain("user-19");
  });

  it("without the session's, draws you with the illustration the value carries", () => {
    render({ type: "user", id: "u1", name: "Natan", avatarRef: "user-04" });
    expect(
      screen
        .getByRole("button", { name: "Responsável: Você" })
        .querySelector('[data-cy="user-avatar"][data-avatar-ref]')
        ?.getAttribute("data-avatar-ref"),
    ).toContain("user-04");
  });

  it("asks for nothing when the current one is picked again", async () => {
    render({ type: "user", id: "u1", name: "Natan" });
    await open("Responsável: Você");
    const current = await screen.findByRole("menuitemradio", { name: "Você" });
    expect(current).toHaveAttribute("aria-checked", "true");
    await userEvent.click(current);
    expect(onChange).not.toHaveBeenCalled();
  });

  it("keeps the agent it is with in the list when it is no longer offered", async () => {
    render({ type: "agent", id: "a9", name: "Antigo", color: 7 }, [SDR]);
    await open("Responsável: Antigo");
    expect(
      await screen.findByRole("menuitemradio", { name: "Antigo" }),
    ).toHaveAttribute("aria-checked", "true");
  });

  it("waits while a change is being saved", () => {
    renderWithProviders(
      <AssigneeMenu value={null} agents={[SDR]} onChange={onChange} isBusy />,
    );
    expect(
      screen.getByRole("button", { name: "Responsável: Sem responsável" }),
    ).toBeDisabled();
  });
});
