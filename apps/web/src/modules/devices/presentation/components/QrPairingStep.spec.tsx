import { describe, expect, it, vi } from "vitest";
import { screen } from "@testing-library/react";
import { renderWithProviders } from "@/test/render";
import { QrPairingStep } from "./QrPairingStep";

const QR = "data:image/png;base64,QR";

describe("QrPairingStep", () => {
  it("shows the code, the steps and a new device's secret", () => {
    renderWithProviders(
      <QrPairingStep
        state="waiting"
        qrDataUrl={QR}
        secret="whsec_0123456789abcdef"
        onRetry={vi.fn()}
      />,
    );

    expect(
      screen.getByRole("img", { name: /QR Code para parear/ }),
    ).toHaveAttribute("src", QR);
    expect(screen.getAllByRole("listitem")).toHaveLength(3);
    expect(screen.getByLabelText("Segredo do webhook")).toBeInTheDocument();
  });

  it("leaves the secret out for a session that has none, and shows its hint", () => {
    renderWithProviders(
      <QrPairingStep
        state="waiting"
        qrDataUrl={QR}
        hint="Use um número que não esteja em Dispositivos."
        onRetry={vi.fn()}
      />,
    );

    expect(screen.queryByLabelText("Segredo do webhook")).toBeNull();
    expect(
      screen.getByText("Use um número que não esteja em Dispositivos."),
    ).toBeInTheDocument();
  });
});
