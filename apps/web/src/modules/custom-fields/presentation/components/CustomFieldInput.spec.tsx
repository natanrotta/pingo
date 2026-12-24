import { useState } from "react";
import { describe, expect, it, vi } from "vitest";
import { screen } from "@testing-library/react";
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
  it.each<[CustomFieldType, string, CustomFieldValue]>([
    ["TEXT", "oi", "oi"],
    ["NUMBER", "-1.5", -1.5],
    ["NUMBER", "1.05", 1.05],
    ["MONETARY", "1990", 1990],
    ["PHONE", "48991023381", "+5548991023381"],
    ["DATE", "2026-12-31", "2026-12-31"],
    ["HOUR", "23:59", "23:59"],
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
    const { input, onChange } = setup("OPTION", "old");
    expect(input()).toHaveDisplayValue("Bronze (removida)");
    await userEvent.selectOptions(input(), "a");
    expect(onChange).toHaveBeenLastCalledWith("a");
    expect(screen.queryByText("Bronze (removida)")).toBeNull();
  });

  it("ticks more than one option", async () => {
    const { onChange } = setup("MULTI_OPTION", ["a"]);
    await userEvent.click(screen.getByText("Prata"));
    expect(onChange).toHaveBeenLastCalledWith(["a", "b"]);
    await userEvent.click(screen.getByText("Prata"));
    await userEvent.click(screen.getByText("Ouro"));
    expect(onChange).toHaveBeenLastCalledWith(null);
  });
});
