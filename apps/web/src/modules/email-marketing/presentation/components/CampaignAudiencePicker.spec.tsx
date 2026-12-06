import { beforeEach, describe, expect, it, vi } from "vitest";
import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { makeContact } from "@/test/factories";
import { renderWithProviders } from "@/test/render";
import {
  emptyCampaign,
  toAudience,
  type AudienceFilter,
  type AudienceSelection,
} from "@/modules/email-marketing/presentation/utils/newCampaign";

const repositories = vi.hoisted(() => ({
  emailCampaigns: { list: vi.fn() },
  contacts: { list: vi.fn() },
  tags: { list: vi.fn() },
}));
vi.mock("@/core/di/repositories", () => ({ repositories }));

const { CampaignAudiencePicker } = await import("./CampaignAudiencePicker");

const FILTER: AudienceFilter = emptyCampaign({ date: "", time: "" }).filter;

const render = (selection: AudienceSelection, filter = FILTER) => {
  const onChange = vi.fn();
  renderWithProviders(
    <CampaignAudiencePicker filter={filter} selection={selection} onChange={onChange} />,
  );
  return { onChange };
};

beforeEach(() => {
  vi.resetAllMocks();
  repositories.tags.list.mockResolvedValue([]);
  repositories.emailCampaigns.list.mockResolvedValue([]);
  repositories.contacts.list.mockResolvedValue({
    contacts: [
      makeContact({ id: "ana", name: "Ana", email: "ana@x.com" }),
      makeContact({ id: "bia", name: "Bia", email: "bia@x.com" }),
    ],
    nextCursor: "more",
    total: 3000,
  });
});

describe("CampaignAudiencePicker", () => {
  it("lists only contacts with an e-mail, and ticks one by one", async () => {
    const { onChange } = render({ mode: "ids", ids: [] });
    await userEvent.click(await screen.findByRole("checkbox", { name: "Bia" }));
    expect(onChange).toHaveBeenCalledWith({
      filter: FILTER,
      selection: { mode: "ids", ids: ["bia"] },
    });
    expect(repositories.contacts.list).toHaveBeenCalledWith(
      expect.objectContaining({ email: "with" }),
      expect.anything(),
    );
  });

  it("selects every contact of the filter, however many, as a filter audience", async () => {
    const filter = {
      ...FILTER,
      campaigns: { participated: ["old"], notParticipated: [] },
    };
    const { onChange } = render({ mode: "ids", ids: [] }, filter);
    await userEvent.click(
      await screen.findByRole("checkbox", { name: /Selecionar todos \(3000\)/ }),
    );
    const next = onChange.mock.calls[0]?.[0];
    expect(next.selection).toEqual({ mode: "filter", total: 3000 });
    expect(toAudience({ ...emptyCampaign({ date: "", time: "" }), ...next })).toEqual({
      kind: "filter",
      campaigns: { participated: ["old"] },
    });
  });

  it("keeps the contacts ticked one by one when the filter changes", async () => {
    const { onChange } = render({ mode: "ids", ids: ["ana"] });
    await screen.findByText("Ana");
    await userEvent.type(screen.getByPlaceholderText("Buscar nome ou e-mail"), "b");
    expect(onChange).toHaveBeenLastCalledWith({
      filter: { ...FILTER, search: "b" },
      selection: { mode: "ids", ids: ["ana"] },
    });
  });

  it("drops 'all of the filter' when the filter changes", async () => {
    const first = render({ mode: "filter", total: 3000 });
    await screen.findByText("Ana");
    // Every row shows ticked and cannot be unticked one by one.
    expect(screen.getByRole("checkbox", { name: "Ana" })).toBeDisabled();
    await userEvent.type(screen.getByPlaceholderText("Buscar nome ou e-mail"), "a");
    expect(first.onChange).toHaveBeenLastCalledWith({
      filter: { ...FILTER, search: "a" },
      selection: { mode: "ids", ids: [] },
    });
  });
});
