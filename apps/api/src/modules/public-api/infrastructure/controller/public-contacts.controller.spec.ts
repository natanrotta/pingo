import type { Request, Response } from "express";
import { PublicContactsController } from "./public-contacts.controller";

const useCase = {
  execute: vi.fn(),
  submit: vi.fn(),
  importContacts: vi.fn().mockResolvedValue({ id: "op", status: "queued" }),
};

vi.mock("tsyringe", async (importOriginal) => ({
  ...((await importOriginal()) as object),
  container: { resolve: vi.fn(() => useCase) },
}));

function mockReqRes(body: unknown = {}, withToken = true) {
  const req = {
    body,
    ...(withToken
      ? {
          apiAuth: {
            accountId: "acc-1",
            tokenId: "tok",
            scopes: ["contacts"],
            deviceIds: ["d"],
          },
        }
      : {}),
  } as unknown as Request;
  const json = vi.fn();
  const res = { json } as unknown as Response;
  const status = vi.fn().mockReturnValue(res);
  Object.assign(res, { status });
  return { req, res, status, json };
}

describe("PublicContactsController", () => {
  const controller = new PublicContactsController();

  beforeEach(() => {
    vi.clearAllMocks();
    useCase.execute.mockResolvedValue({ created: 1 });
  });

  it("imports into the token's account, as an API import", async () => {
    const { req, res, status, json } = mockReqRes({
      contacts: [{ email: "ana@x.com" }],
    });
    await controller.import(req, res);
    expect(useCase.importContacts).toHaveBeenCalledWith(
      { accountId: "acc-1", tokenId: "tok" },
      req.body.contacts,
    );
    expect(status).toHaveBeenCalledWith(202);
    expect(json).toHaveBeenCalledWith({
      ok: true,
      data: { id: "op", status: "queued" },
    });
  });

  it("lists and tags in the token's account, never one from the body", async () => {
    const { req, res } = mockReqRes({ search: "ana", accountId: "other" });
    await controller.list(req, res);
    expect(useCase.execute).toHaveBeenCalledWith({
      search: "ana",
      accountId: "acc-1",
    });

    const tag = mockReqRes({ contactIds: ["c"], action: "addTag", tagId: "t" });
    await controller.tag(tag.req, tag.res);
    expect(useCase.submit).toHaveBeenCalledWith(
      { accountId: "acc-1", tokenId: "tok" },
      { type: "contacts", input: tag.req.body },
    );
    expect(tag.status).toHaveBeenCalledWith(202);
  });

  it("lists the account's tags", async () => {
    const { req, res } = mockReqRes();
    await controller.listTags(req, res);
    expect(useCase.execute).toHaveBeenCalledWith("acc-1");
  });

  it("refuses a request without a token", async () => {
    const { req, res } = mockReqRes({}, false);
    await expect(controller.listTags(req, res)).rejects.toMatchObject({
      statusCode: 401,
    });
  });
});
