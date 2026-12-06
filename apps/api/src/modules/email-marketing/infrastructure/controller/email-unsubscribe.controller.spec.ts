import type { Request, Response } from "express";
import { EmailUnsubscribeController } from "./email-unsubscribe.controller";

const useCase = vi.hoisted(() => ({ find: vi.fn(), execute: vi.fn() }));
vi.mock("tsyringe", async (importOriginal) => ({
  ...((await importOriginal()) as object),
  container: { resolve: vi.fn(() => useCase) },
}));

function reqRes(body: unknown = {}) {
  const req = { params: { token: "r-1.sig" }, body } as unknown as Request;
  const res = {
    status: vi.fn(),
    set: vi.fn(),
    type: vi.fn(),
    send: vi.fn(),
    end: vi.fn(),
  };
  for (const fn of [res.status, res.set, res.type]) fn.mockReturnValue(res);
  return { req, res: res as unknown as Response & typeof res };
}

describe("EmailUnsubscribeController", () => {
  const controller = new EmailUnsubscribeController();

  beforeEach(() => vi.clearAllMocks());

  it("GET shows a confirmation with the sender escaped, and unsubscribes nobody", async () => {
    useCase.find.mockResolvedValue({ fromName: "<b>Loja</b>" });
    const { req, res } = reqRes();
    await controller.page(req, res);
    expect(res.status).toHaveBeenCalledWith(200);
    const html = res.send.mock.calls[0]?.[0] as string;
    expect(html).toContain(
      "Você não vai mais receber e-mails de &lt;b&gt;Loja&lt;/b&gt;.",
    );
    expect(html).toContain('<form method="post">');
    expect(html).not.toContain("<script");
    expect(res.set).toHaveBeenCalledWith(
      expect.objectContaining({ "Cache-Control": "no-store" }),
    );
    expect(useCase.execute).not.toHaveBeenCalled();
  });

  it("GET of an invalid link is a 404 page", async () => {
    useCase.find.mockResolvedValue(null);
    const { req, res } = reqRes();
    await controller.page(req, res);
    expect(res.status).toHaveBeenCalledWith(404);
    expect(res.send.mock.calls[0]?.[0]).toContain("Link inválido");
  });

  it("a one-click POST (RFC 8058) unsubscribes and answers 204", async () => {
    useCase.execute.mockResolvedValue({ fromName: "Loja" });
    const { req, res } = reqRes({ "List-Unsubscribe": "One-Click" });
    await controller.unsubscribe(req, res);
    expect(useCase.execute).toHaveBeenCalledWith("r-1.sig");
    expect(res.status).toHaveBeenCalledWith(204);
    expect(res.end).toHaveBeenCalled();
  });

  it("the page's button unsubscribes and says it is done", async () => {
    useCase.execute.mockResolvedValue({ fromName: null });
    const { req, res } = reqRes({ confirm: "1" });
    await controller.unsubscribe(req, res);
    expect(res.status).toHaveBeenCalledWith(200);
    expect(res.send.mock.calls[0]?.[0]).toContain(
      "Você não vai mais receber e-mails deste remetente.",
    );
  });

  it("a POST of an invalid link is a 404", async () => {
    useCase.execute.mockResolvedValue(null);
    const { req, res } = reqRes();
    await controller.unsubscribe(req, res);
    expect(res.status).toHaveBeenCalledWith(404);
  });
});
