import { makePipelineWebhook } from "@modules/pipeline/test/pipeline.factory";
import { ErrorCodes } from "@shared/error/error-codes";
import {
  assertWebhookFields,
  webhookLineOf,
  webhookTokenContext,
} from "./pipeline-webhook.entity";

describe("PipelineWebhook", () => {
  it("shows its owner the form, the counts and the token given, never the sealed one", () => {
    const webhook = makePipelineWebhook({
      sealedToken: "sealed",
      receivedCount: 3,
      lastReceivedAt: new Date("2026-02-01T10:00:00Z"),
    });
    const dto = webhook.toJSON("whsec_open");
    expect(dto).toMatchObject({
      id: webhook.id,
      pipelineId: "pipeline-1",
      publicId: "wh_0123456789abcdef",
      mode: "CONTACT_AND_DEAL",
      token: "whsec_open",
      receivedCount: 3,
      lastReceivedAt: "2026-02-01T10:00:00.000Z",
    });
    expect(JSON.stringify(dto)).not.toContain("sealed");
    expect(dto).not.toHaveProperty("accountId");
  });

  it("gives the receiver its config, without the counts", () => {
    const config = makePipelineWebhook({
      receivedCount: 9,
      assignee: { type: "agent", id: "ag-1", name: "SDR", color: 4 },
    }).config;
    expect(config).toMatchObject({
      accountId: "account-1",
      publicId: "wh_0123456789abcdef",
      name: "Formulário do site",
      isActive: true,
    });
    // Only who it is: the names are read when it is shown.
    expect(config.assignee).toEqual({ type: "agent", agentId: "ag-1" });
    expect(config).not.toHaveProperty("receivedCount");
  });

  it("seals the token for its own public id", () => {
    expect(webhookTokenContext("wh_a")).toBe("pipeline-webhook:wh_a");
    expect(webhookTokenContext("wh_a")).not.toBe(webhookTokenContext("wh_b"));
  });
});

describe("assertWebhookFields", () => {
  const code = (fn: () => void) => {
    try {
      fn();
      return null;
    } catch (error) {
      return (error as { code: string }).code;
    }
  };

  it("takes the phone or the e-mail, each field once", () => {
    expect(
      code(() => assertWebhookFields([{ key: "f", field: "phone" }])),
    ).toBe(null);
    expect(
      code(() =>
        assertWebhookFields([
          { key: "n", field: "name" },
          { key: "e", field: "email" },
        ]),
      ),
    ).toBe(null);
  });

  it("takes a custom field once per record, of at most 5 templates in each", () => {
    const line = (
      kind: "contact" | "deal",
      templateId: string,
      fieldId = `field-${templateId}`,
    ) => ({ key: "k", kind, templateId, fieldId });
    const five = ["1", "2", "3", "4", "5"];
    const check = (...lines: ReturnType<typeof line>[]) =>
      code(() => assertWebhookFields([{ key: "e", field: "email" }, ...lines]));
    expect(
      check(
        ...five.map((id) => line("contact", id)),
        ...five.map((id) => line("deal", id)),
        line("contact", "1", "another"),
      ),
    ).toBe(null);
    expect(check(line("contact", "1"), line("contact", "1"))).toBe(
      ErrorCodes.PIPELINE_WEBHOOK_INVALID_MAPPING,
    );
    expect(check(...[...five, "6"].map((id) => line("deal", id)))).toBe(
      ErrorCodes.PIPELINE_WEBHOOK_INVALID_MAPPING,
    );
  });

  it("reads a stored line of either shape, and none of another", () => {
    const custom = {
      key: "k",
      kind: "deal",
      templateId: "t",
      fieldId: "f",
    };
    expect(webhookLineOf({ key: "k", field: "name", more: 1 })).toEqual({
      key: "k",
      field: "name",
    });
    expect(webhookLineOf(custom)).toEqual(custom);
    for (const bad of [
      null,
      "x",
      { field: "name" },
      { key: "k", field: "cpf" },
      { ...custom, kind: "company" },
      { ...custom, fieldId: undefined },
    ]) {
      expect(webhookLineOf(bad)).toBeNull();
    }
  });

  it("refuses a repeated field, and a mapping that reaches nobody", () => {
    expect(
      code(() =>
        assertWebhookFields([
          { key: "a", field: "email" },
          { key: "b", field: "email" },
        ]),
      ),
    ).toBe(ErrorCodes.PIPELINE_WEBHOOK_INVALID_MAPPING);
    expect(code(() => assertWebhookFields([{ key: "n", field: "name" }]))).toBe(
      ErrorCodes.PIPELINE_WEBHOOK_INVALID_MAPPING,
    );
    expect(code(() => assertWebhookFields([]))).toBe(
      ErrorCodes.PIPELINE_WEBHOOK_INVALID_MAPPING,
    );
  });
});
