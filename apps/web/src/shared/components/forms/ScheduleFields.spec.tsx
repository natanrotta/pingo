import { describe, expect, it, vi } from "vitest";
import { fireEvent, screen } from "@testing-library/react";
import { renderWithProviders } from "@/test/render";
import { ScheduleFields } from "./ScheduleFields";

const VALUE = { date: "2026-12-12", time: "09:00" };

describe("ScheduleFields", () => {
  it("shows the date and the time, with the helper about São Paulo's time", () => {
    renderWithProviders(
      <ScheduleFields value={VALUE} onChange={() => undefined} dataCy="x" />,
    );
    expect(screen.getByLabelText("Data")).toHaveValue("2026-12-12");
    expect(screen.getByLabelText("Hora")).toHaveValue("09:00");
    expect(screen.getByText(/Horário de Brasília/)).toBeInTheDocument();
    expect(screen.getByLabelText("Data")).toHaveAttribute("data-cy", "x-date");
    expect(screen.getByLabelText("Hora")).toHaveAttribute("data-cy", "x-time");
  });

  it("changes one field and keeps the other", () => {
    const onChange = vi.fn();
    renderWithProviders(
      <ScheduleFields value={VALUE} onChange={onChange} dataCy="x" />,
    );
    fireEvent.change(screen.getByLabelText("Hora"), {
      target: { value: "10:30" },
    });
    expect(onChange).toHaveBeenCalledWith({
      date: "2026-12-12",
      time: "10:30",
    });
    fireEvent.change(screen.getByLabelText("Data"), {
      target: { value: "2026-12-13" },
    });
    expect(onChange).toHaveBeenLastCalledWith({
      date: "2026-12-13",
      time: "09:00",
    });
  });

  it("says the error in place of the helper", () => {
    renderWithProviders(
      <ScheduleFields
        value={VALUE}
        onChange={() => undefined}
        error="Agende para depois"
        dataCy="x"
      />,
    );
    expect(screen.getByRole("alert")).toHaveTextContent("Agende para depois");
    expect(screen.queryByText(/Horário de Brasília/)).not.toBeInTheDocument();
  });
});
