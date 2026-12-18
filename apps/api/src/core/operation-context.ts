import { AsyncLocalStorage } from "node:async_hooks";

type Source =
  { requestId: string } | { parentJobId: string; parentAttempt: number };
export const operationContext = new AsyncLocalStorage<Source>();

// Link enqueue to the originating HTTP request or worker without propagating
// customer data through the queue or changing the worker's input contract.
export function enqueueFields(queue: string, jobId: string, data: object) {
  const eventId =
    queue === "crm-event" &&
    "id" in data &&
    typeof data.id === "string" &&
    /^[a-f\d]{8}-(?:[a-f\d]{4}-){3}[a-f\d]{12}$/i.test(data.id)
      ? data.id
      : undefined;
  return {
    ...operationContext.getStore(),
    queue,
    jobId,
    ...(eventId && { eventId }),
  };
}
