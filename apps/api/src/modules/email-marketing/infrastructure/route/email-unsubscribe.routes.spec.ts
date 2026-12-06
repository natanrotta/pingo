import type { AddressInfo } from "node:net";
import express from "express";
import { emailUnsubscribeRoutes } from "./email-unsubscribe.routes";

const useCase = vi.hoisted(() => ({ find: vi.fn(), execute: vi.fn() }));
vi.mock("tsyringe", async (importOriginal) => ({
  ...((await importOriginal()) as object),
  container: { resolve: vi.fn(() => useCase) },
}));
vi.mock("@core/http/middlewares/rate-limit-store", () => ({
  createRateLimitStore: () => undefined,
}));

describe("email unsubscribe routes (public, no session)", () => {
  let server: ReturnType<express.Express["listen"]>;
  let base: string;

  beforeEach(async () => {
    vi.clearAllMocks();
    const app = express();
    app.use("/api/email/unsubscribe", emailUnsubscribeRoutes);
    server = app.listen(0, "127.0.0.1");
    await new Promise((resolve) => server.once("listening", resolve));
    base = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api/email/unsubscribe`;
  });

  afterEach(async () => {
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
  });

  it("takes a mail client's one-click POST with its form body: 204", async () => {
    useCase.execute.mockResolvedValue({ fromName: "Loja" });
    const response = await fetch(`${base}/r-1.sig`, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: "List-Unsubscribe=One-Click",
    });
    expect(response.status).toBe(204);
    expect(useCase.execute).toHaveBeenCalledWith("r-1.sig");
  });

  it("answers the page's form with a page", async () => {
    useCase.execute.mockResolvedValue({ fromName: "Loja" });
    const response = await fetch(`${base}/r-1.sig`, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: "confirm=1",
    });
    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toMatch(/text\/html/);
    expect(await response.text()).toContain(
      "Você não vai mais receber e-mails de Loja.",
    );
  });

  it("serves the confirmation on GET without unsubscribing", async () => {
    useCase.find.mockResolvedValue({ fromName: "Loja" });
    const response = await fetch(`${base}/r-1.sig`);
    expect(response.status).toBe(200);
    expect(useCase.execute).not.toHaveBeenCalled();
  });
});
