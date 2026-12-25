import type { Request, Response } from "express";
import { RecordCustomFieldsController } from "./record-custom-fields.controller";

const mockExecute = vi.fn();

vi.mock("tsyringe", async (importOriginal) => ({
  ...((await importOriginal()) as object),
  container: { resolve: vi.fn(() => ({ execute: mockExecute })) },
}));

describe.each(["contact", "deal"] as const)(
  "RecordCustomFieldsController (%s)",
  (kind) => {
    const controller = new RecordCustomFieldsController(kind);
    const json = vi.fn();
    const status = vi.fn();
    const res = { status } as unknown as Response;
    const body = { values: { f1: "x" } };
    const req = {
      params: { id: "r1", templateId: "t1", fieldId: "f1" },
      body,
      auth: { accountId: "acc-1" },
    } as unknown as Request;
    const record = { kind, accountId: "acc-1", id: "r1" };

    beforeEach(() => {
      vi.clearAllMocks();
      status.mockReturnValue({ json });
      mockExecute.mockResolvedValue({ templates: [] });
    });

    it.each([
      ["get", [record]],
      ["link", [record, "t1"]],
      ["unlink", [record, "t1"]],
      ["upgrade", [record, "t1"]],
      ["hideField", [record, "t1", "f1"]],
      ["saveValues", [record, body]],
    ] as const)("%s → 200", async (method, args) => {
      await controller[method](req, res);
      expect(mockExecute).toHaveBeenCalledWith(...args);
      expect(status).toHaveBeenCalledWith(200);
      expect(json).toHaveBeenCalledWith({ ok: true, data: { templates: [] } });
    });
  },
);
