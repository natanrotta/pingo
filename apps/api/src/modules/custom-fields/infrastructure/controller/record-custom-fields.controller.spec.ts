import type { Request, Response } from "express";
import { userOrigin } from "@modules/activity/domain/value-object/actor";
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
      auth: { accountId: "acc-1", userId: "u-1" },
    } as unknown as Request;
    const byUser = userOrigin("u-1");
    const record = { kind, accountId: "acc-1", id: "r1" };

    beforeEach(() => {
      vi.clearAllMocks();
      status.mockReturnValue({ json });
      mockExecute.mockResolvedValue({ templates: [] });
    });

    it.each([
      ["get", [record]],
      ["link", [record, "t1", byUser]],
      ["unlink", [record, "t1", byUser]],
      ["upgrade", [record, "t1", byUser]],
      ["hideField", [record, "t1", "f1", byUser]],
      ["saveValues", [record, body, byUser]],
    ] as const)("%s → 200", async (method, args) => {
      await controller[method](req, res);
      expect(mockExecute).toHaveBeenCalledWith(...args);
      expect(status).toHaveBeenCalledWith(200);
      expect(json).toHaveBeenCalledWith({ ok: true, data: { templates: [] } });
    });
  },
);
