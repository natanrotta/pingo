import type { Request, Response } from "express";
import { ForbiddenError } from "@shared/error";
import { actionPermissions } from "./action-permissions";

function check(
  method: string,
  url: string,
  features: string[],
  role = "USER",
  type = "text",
) {
  const req = {
    method,
    url,
    headers: {},
    body: { message: { type } },
    auth: { active: { features, role } },
  } as unknown as Request;
  return new Promise<unknown>((resolve) =>
    actionPermissions(req, {} as Response, resolve),
  );
}

it.each([
  ["PUT", "/email-marketing/connection", "EMAIL_MARKETING"],
  ["POST", "/email-marketing/campaigns/a/start", "EMAIL_MARKETING"],
  ["POST", "/email-marketing/campaigns/a/resume", "EMAIL_MARKETING"],
  ["POST", "/email-marketing/campaigns/a/schedule", "EMAIL_MARKETING"],
  ["POST", "/ai/actions/a/approve", "AI_ACTIONS"],
  ["POST", "/ai/actions/a/confirm", "AI_ACTIONS"],
  ["POST", "/ai/actions/a/retry", "AI_ACTIONS"],
  ["PATCH", "/ai/agents/a", "AI_ACTIONS"],
  ["GET", "/ai/agents/a/works", "AI_ACTIONS"],
  ["POST", "/ai/agents/a/works/w/resend", "AI_ACTIONS"],
  ["POST", "/ai/notifications/phone/code", "AI_ACTIONS"],
  ["POST", "/official/templates/sync", "TEMPLATES"],
  ["PUT", "/pipeline/pipelines/a/stalled", "PIPELINE"],
  ["GET", "/pipeline/webhooks/assignees", "PIPELINE_WEBHOOKS"],
  ["PUT", "/pipeline/webhooks/a/assignee", "PIPELINE_WEBHOOKS"],
])("requires an administrator for %s %s", async (method, url, key) => {
  expect(await check(method, url, [key, "CONTACTS"])).toBeInstanceOf(
    ForbiddenError,
  );
  expect(await check(method, url, ["CONTACTS"], "ADMIN")).toBeInstanceOf(
    ForbiddenError,
  );
  expect(await check(method, url, [key, "CONTACTS"], "ADMIN")).toBeUndefined();
});

it("separates audience access from stopping a campaign", async () => {
  const path = "/email-marketing/campaigns";
  for (const suffix of ["/audience", "/a/start", "/a/resume", "/a/schedule"]) {
    expect(
      await check("POST", path + suffix, ["EMAIL_MARKETING"], "ADMIN"),
    ).toBeInstanceOf(ForbiddenError);
  }
  expect(
    await check("POST", path + "/a/pause", ["EMAIL_MARKETING"], "ADMIN"),
  ).toBeUndefined();
});
it("requires templates only for template sends", async () => {
  const path = "/official/devices/a/messages";
  expect(await check("POST", path, [])).toBeUndefined();
  expect(await check("POST", path, [], "USER", "template")).toBeInstanceOf(
    ForbiddenError,
  );
  expect(
    await check("POST", path, ["TEMPLATES"], "USER", "template"),
  ).toBeUndefined();
});
