import { classifyOperation, routeTemplate } from "./operation-metrics";
import { operationContext, enqueueFields } from "../operation-context";
import { observeJob } from "../provider/queue/job-observation";
import { mockLoggerProvider } from "@test/mocks";

it.each([
  ["/api/contacts/private", "dashboard", "contacts"],
  ["/api/v1/contacts/private", "rest", "contacts"],
  ["/api/mcp", "mcp", "rpc"],
  ["/api/webhooks/instagram/private", "channel", "instagram"],
  ["/api/webhooks/private", "channel", "other"],
  ["/api/hooks/private", "channel", "pipeline"],
  ["/api/v1/private", "rest", "other"],
])("limits operation labels for %s", (path, surface, resource) => {
  expect(classifyOperation(path)).toEqual({ surface, resource });
});

it("isolates concurrent requests and attributes nested jobs to the right attempt", async () => {
  const id = "675f3654-3196-4dce-b6b8-430b72390171";
  await Promise.all(
    ["a", "b"].map((requestId) =>
      operationContext.run({ requestId }, async () => {
        await Promise.resolve();
        expect(
          enqueueFields("crm-event", "job", { id, phone: "private" }),
        ).toEqual({ requestId, queue: "crm-event", jobId: "job", eventId: id });
        await observeJob(
          "queue",
          {
            id: "job",
            retryCount: 1,
            retryLimit: 3,
            createdOn: new Date(),
            startAfter: new Date(),
          },
          mockLoggerProvider(),
          async () => {
            expect(
              enqueueFields("crm-event", "child", { id: "private" }),
            ).toEqual({
              parentJobId: "job",
              parentAttempt: 2,
              queue: "crm-event",
              jobId: "child",
            });
          },
        );
        expect(operationContext.getStore()).toEqual({ requestId });
      }),
    ),
  );
  expect(operationContext.getStore()).toBeUndefined();
});

it("uses only registered string templates for cost attribution", () => {
  expect(routeTemplate("/:id/history")).toBe("/:id/history");
  for (const pattern of [
    undefined,
    /test/,
    ["/"],
    "/?secret",
    "/".repeat(129),
  ]) {
    expect(routeTemplate(pattern)).toBe("other");
  }
});
