import { describe, expect, it, vi } from "vitest";
import { useState } from "react";
import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderWithProviders } from "@/test/render";
import type { TypedPhone } from "@/modules/contacts/presentation/utils/phoneInput";
import { PhoneInput } from "./PhoneInput";

function Harness({
  initial = { country: "BR", number: "" },
  onChange,
}: {
  initial?: TypedPhone;
  onChange: (phone: TypedPhone) => void;
}) {
  const [phone, setPhone] = useState(initial);
  return (
    <PhoneInput
      label="Telefone"
      country={phone.country}
      number={phone.number}
      onChange={(next) => {
        setPhone(next);
        onChange(next);
      }}
    />
  );
}

const render = (initial?: TypedPhone) => {
  const onChange = vi.fn();
  renderWithProviders(<Harness initial={initial} onChange={onChange} />);
  return { onChange };
};

describe("PhoneInput", () => {
  it("shows Brazil with its mask and masks what is typed", async () => {
    const { onChange } = render();
    const country = screen.getByRole("button", {
      name: "País do telefone: Brasil",
    });
    expect(country).toHaveTextContent("+55");
    const number = screen.getByLabelText("Telefone");
    expect(number).toHaveAttribute("placeholder", "(00) 00000-0000");

    await userEvent.type(number, "48991023381");
    expect(number).toHaveValue("(48) 99102-3381");
    expect(onChange).toHaveBeenLastCalledWith({
      country: "BR",
      number: "(48) 99102-3381",
    });
  });

  it("finds another country in the list and keeps plain digits for it", async () => {
    const { onChange } = render({ country: "BR", number: "(21) 2555-0123" });
    await userEvent.click(
      screen.getByRole("button", { name: "País do telefone: Brasil" }),
    );
    await userEvent.type(
      await screen.findByRole("textbox", { name: "Buscar país" }),
      "estados unidos",
    );
    await userEvent.click(
      await screen.findByRole("option", { name: /Estados Unidos/ }),
    );

    expect(onChange).toHaveBeenLastCalledWith({
      country: "US",
      number: "2125550123",
    });
    expect(
      screen.getByRole("button", { name: "País do telefone: Estados Unidos" }),
    ).toHaveTextContent("+1");
    const number = screen.getByLabelText("Telefone");
    expect(number).toHaveValue("2125550123");
    expect(number).toHaveAttribute("placeholder", "Número");
  });

  it("says when no country matches the search", async () => {
    render();
    await userEvent.click(
      screen.getByRole("button", { name: "País do telefone: Brasil" }),
    );
    await userEvent.type(
      await screen.findByRole("textbox", { name: "Buscar país" }),
      "zzzz",
    );
    expect(screen.getByText("Nenhum país encontrado")).toBeInTheDocument();
  });

  it("switches to the country of a number pasted with +", async () => {
    const { onChange } = render();
    const number = screen.getByLabelText("Telefone");
    await userEvent.click(number);
    await userEvent.paste("+351 912 345 678");
    expect(onChange).toHaveBeenLastCalledWith({
      country: "PT",
      number: "912345678",
    });
  });
});
