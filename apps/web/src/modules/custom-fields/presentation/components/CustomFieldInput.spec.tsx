import { useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type {
  CustomFieldType,
  CustomFieldValue,
} from "@/modules/custom-fields/domain/entities/CustomField";
import { renderWithProviders } from "@/test/render";
import { CustomFieldInput } from "./CustomFieldInput";

const options = [
  { id: "a", label: "Ouro", isArchived: false },
  { id: "b", label: "Prata", isArchived: false },
  { id: "old", label: "Bronze", isArchived: true },
];

const setup = (
  type: CustomFieldType,
  initial: CustomFieldValue | null = null,
) => {
  const onChange = vi.fn();
  function Harness() {
    const [value, setValue] = useState(initial);
    return (
      <CustomFieldInput
        field={{ type, options }}
        label="Campo"
        value={value}
        onChange={(next) => {
          setValue(next);
          onChange(next);
        }}
      />
    );
  }
  renderWithProviders(<Harness />);
  return { input: () => screen.getByLabelText("Campo"), onChange };
};

describe("CustomFieldInput", () => {
  // A zero-sized jsdom viewport makes floating controls hide as detached.
  beforeEach(() => {
    vi.spyOn(document.documentElement, "clientWidth", "get").mockReturnValue(
      1024,
    );
    vi.spyOn(document.documentElement, "clientHeight", "get").mockReturnValue(
      768,
    );
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockReturnValue(
      new DOMRect(40, 40, 220, 32),
    );
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it.each([
    ["TEXT", "Digite aqui…"],
    ["NUMBER", "Digite um número…"],
  ] as const)(
    "hints at the input for an empty %s without setting a value",
    (type, hint) => {
      const { input, onChange } = setup(type);
      expect(input()).toHaveAttribute("placeholder", hint);
      expect(input()).toHaveDisplayValue("");
      expect(onChange).not.toHaveBeenCalled();
    },
  );

  it.each<[CustomFieldType, string, CustomFieldValue]>([
    ["TEXT", "oi", "oi"],
    ["NUMBER", "-1.5", -1.5],
    ["NUMBER", "1.05", 1.05],
    ["MONETARY", "1990", 1990],
    ["PHONE", "48991023381", "+5548991023381"],
    ["DATE", "2026-12-31", "2026-12-31"],
    ["DATE", "31/12/2026", "2026-12-31"],
    ["DATE", "31122026", "2026-12-31"],
    ["HOUR", "23:59", "23:59"],
    ["HOUR", "1407", "14:07"],
  ])("%s keeps %s", async (type, typed, value) => {
    const { input, onChange } = setup(type);
    await userEvent.type(input(), typed);
    expect(onChange).toHaveBeenLastCalledWith(value);
  });

  it("shows half a phone as it is typed", async () => {
    const { input } = setup("PHONE");
    await userEvent.type(input(), "4899");
    expect(input()).toHaveValue("(48) 99");
  });

  it("clears an answer to none", async () => {
    const { input, onChange } = setup("NUMBER", 0);
    await userEvent.clear(input());
    expect(onChange).toHaveBeenLastCalledWith(null);
  });

  it("offers an option taken out only where it is the answer", async () => {
    const { onChange } = setup("OPTION", "old");
    const trigger = screen.getByRole("combobox", { name: "Campo" });
    expect(trigger).toHaveTextContent("Bronze (removida)");
    await userEvent.click(trigger);
    const menu = await screen.findByRole("listbox");
    await waitFor(() => expect(menu).toHaveFocus());
    menu.scrollTo = () => undefined; // jsdom does not implement element scrolling.
    await userEvent.click(within(menu).getByRole("option", { name: "Ouro" }));
    await waitFor(() => expect(onChange).toHaveBeenLastCalledWith("a"));
    expect(trigger).toHaveTextContent("Ouro");
    await userEvent.click(trigger);
    expect(
      within(await screen.findByRole("listbox")).queryByText(
        "Bronze (removida)",
      ),
    ).toBeNull();
  });

  it("keeps the list open for multiple picks and clears the last one", async () => {
    const { onChange } = setup("MULTI_OPTION", ["a"]);
    await userEvent.click(screen.getByRole("combobox", { name: "Campo" }));
    const menu = await screen.findByRole("listbox");
    await waitFor(() => expect(menu).toHaveFocus());
    const list = within(menu);
    await userEvent.click(list.getByRole("option", { name: "Prata" }));
    expect(onChange).toHaveBeenLastCalledWith(["a", "b"]);
    await userEvent.click(list.getByRole("option", { name: "Prata" }));
    await userEvent.click(list.getByRole("option", { name: "Ouro" }));
    expect(onChange).toHaveBeenLastCalledWith(null);
  });

  it("drops an option of another version once the answer changes", async () => {
    const { onChange } = setup("MULTI_OPTION", ["a", "gone"]);
    await userEvent.click(screen.getByRole("combobox", { name: "Campo" }));
    const menu = await screen.findByRole("listbox");
    await waitFor(() => expect(menu).toHaveFocus());
    await userEvent.click(within(menu).getByRole("option", { name: "Prata" }));
    expect(onChange).toHaveBeenLastCalledWith(["a", "b"]);
  });

  it("picks a quarter hour from the list", async () => {
    const { input, onChange } = setup("HOUR");
    await userEvent.click(input());
    await userEvent.click(await screen.findByRole("option", { name: "00:15" }));
    expect(onChange).toHaveBeenLastCalledWith("00:15");
    expect(input()).toHaveValue("00:15");
  });

  it("opens the month of the answer and picks a new day", async () => {
    const { input, onChange } = setup("DATE", "2026-12-10");
    expect(input()).toHaveValue("10/12/2026");
    await userEvent.click(input());
    const calendar = within(
      await screen.findByRole("dialog", { name: "Abrir calendário" }),
    );
    await userEvent.click(calendar.getByText("24"));
    expect(onChange).toHaveBeenLastCalledWith("2026-12-24");
    expect(input()).toHaveValue("24/12/2026");
  });
});
