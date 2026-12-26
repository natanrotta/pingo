import { ACCOUNT_EVENT_TYPES, DEVICE_TYPES } from "@pingo/shared-types";
import { Request, Response } from "express";
import { ContactsController } from "./contacts.controller";

const mockExecute = vi.fn();

vi.mock("tsyringe", async (importOriginal) => ({
  ...((await importOriginal()) as object),
  container: {
    resolve: vi.fn(() => ({ execute: mockExecute, submit: mockExecute })),
  },
}));

function mockReqRes(overrides: Partial<Request> = {}) {
  const req = {
    body: {},
    params: { id: "c1" },
    auth: { userId: "u-1", accountId: "acc-1", language: "pt-BR" },
    ...overrides,
  } as unknown as Request;
  const json = vi.fn();
  const send = vi.fn();
  const status = vi.fn().mockReturnValue({ json, send });
  const res = { status, json, send } as unknown as Response;
  return { req, res, status, json, send };
}

/** Every change of the dashboard is the session's user's. */
const byUser = { actor: { type: "user", userId: "u-1" }, source: "dashboard" };

describe("ContactsController", () => {
  const controller = new ContactsController();

  beforeEach(() => {
    vi.clearAllMocks();
    mockExecute.mockResolvedValue({ id: "c1" });
  });

  it("list → 200, always for the session's account", async () => {
    const { req, res, json } = mockReqRes({
      body: { limit: 10, accountId: "someone-else" },
    });
    const page = {
      contacts: [{ id: "c1", tags: [] }],
      nextCursor: null,
      total: 1,
    };
    mockExecute.mockResolvedValue(page);
    await controller.list(req, res);
    expect(mockExecute).toHaveBeenCalledWith({ limit: 10, accountId: "acc-1" });
    expect(json).toHaveBeenCalledWith({ ok: true, data: page });
  });

  it("hides disabled tags, preserves associations and rejects restricted filters", async () => {
    const { req, res, json } = mockReqRes({ body: { tagIds: [] } });
    req.auth.active = {
      id: "acc-1",
      name: "A",
      role: "USER",
      owner: false,
      features: ["CONTACTS"],
    };
    mockExecute.mockResolvedValue({ id: "c1", tags: [{ label: "private" }] });
    await controller.update(req, res);
    expect(mockExecute).toHaveBeenCalledWith({
      accountId: "acc-1",
      id: "c1",
      tagIds: undefined,
      origin: byUser,
    });
    expect(json).toHaveBeenCalledWith({
      ok: true,
      data: { id: "c1", tags: [] },
    });
    req.body = { tagIds: ["t1"] };
    await expect(controller.update(req, res)).rejects.toThrow("Tag selection");
    req.body = { campaigns: { participated: ["campaign"] } };
    await expect(controller.list(req, res)).rejects.toThrow("Campaign filters");
    expect(mockExecute).toHaveBeenCalledTimes(1);
  });

  it("get → 200", async () => {
    const { req, res, status } = mockReqRes();
    await controller.get(req, res);
    expect(mockExecute).toHaveBeenCalledWith("acc-1", "c1");
    expect(status).toHaveBeenCalledWith(200);
  });

  it("history → 200 with the lines of the modules the reader has", async () => {
    const { req, res, status, json } = mockReqRes({
      query: { kind: "deal", limit: 20 },
    } as unknown as Partial<Request>);
    mockExecute.mockResolvedValue({ events: [] });
    const typesFor = async (features?: string[], tagOptions = false) => {
      req.auth.active = features && {
        id: "acc-1",
        name: "A",
        role: "USER",
        owner: false,
        features: features as never,
        tagOptions,
      };
      await controller.history(req, res);
      return (mockExecute.mock.lastCall![0] as { types: string[] }).types;
    };

    expect(await typesFor()).toEqual(ACCOUNT_EVENT_TYPES);
    expect(mockExecute).toHaveBeenLastCalledWith({
      accountId: "acc-1",
      contactId: "c1",
      kind: "deal",
      limit: 20,
      types: ACCOUNT_EVENT_TYPES,
      channels: DEVICE_TYPES,
    });
    expect(status).toHaveBeenCalledWith(200);
    expect(json).toHaveBeenCalledWith({ ok: true, data: { events: [] } });

    expect(await typesFor(["CONTACTS"])).toEqual([
      "contact.created",
      "contact.updated",
      "contact.merged",
      "contact.deleted",
    ]);
    expect(await typesFor(["CONTACTS", "INBOX"], true)).toEqual([
      "contact.created",
      "contact.updated",
      "contact.tagged",
      "contact.untagged",
      "contact.merged",
      "contact.deleted",
      ...ACCOUNT_EVENT_TYPES.filter((type) => /^chats?\./.test(type)),
    ]);
    expect(await typesFor(["PIPELINE", "AI_ACTIONS"])).toEqual(
      expect.arrayContaining(["deal.won", "action.decided", "handoff.opened"]),
    );
    await typesFor(["INBOX", "WHATSAPP_QR"]);
    expect(mockExecute).toHaveBeenLastCalledWith(
      expect.objectContaining({ channels: ["WHATSAPP"] }),
    );
  });

  it("create → 201", async () => {
    const { req, res, status } = mockReqRes({ body: { name: "Ana" } });
    await controller.create(req, res);
    expect(mockExecute).toHaveBeenCalledWith({
      name: "Ana",
      accountId: "acc-1",
      origin: byUser,
    });
    expect(status).toHaveBeenCalledWith(201);
  });

  it("update → 200 for the id of the path", async () => {
    const { req, res, status } = mockReqRes({ body: { name: "Ana", id: "x" } });
    await controller.update(req, res);
    expect(mockExecute).toHaveBeenCalledWith({
      name: "Ana",
      accountId: "acc-1",
      id: "c1",
      origin: byUser,
    });
    expect(status).toHaveBeenCalledWith(200);
  });

  it("delete → 204", async () => {
    const { req, res, status, send } = mockReqRes();
    await controller.delete(req, res);
    expect(mockExecute).toHaveBeenCalledWith("acc-1", "c1", byUser);
    expect(status).toHaveBeenCalledWith(204);
    expect(send).toHaveBeenCalled();
  });

  it("bulk → 202", async () => {
    const { req, res, status } = mockReqRes({
      body: { contactIds: ["c1"], action: "delete" },
    });
    await controller.bulk(req, res);
    expect(mockExecute).toHaveBeenCalledWith(
      { accountId: "acc-1", userId: "u-1" },
      { type: "contacts", input: req.body },
    );
    expect(status).toHaveBeenCalledWith(202);
  });
});
