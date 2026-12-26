export interface DeferredEvent {
  source: "instagram" | "whatsapp" | "email";
  accountId: string;
  targetId: string;
  kind: string;
  payload: unknown;
}
export interface IEventInbox {
  schedule(event: DeferredEvent, key?: string): Promise<void>;
}
export interface ILeadReceipts {
  once<T>(
    accountId: string,
    endpoint: string,
    key: string,
    payload: unknown,
    run: () => Promise<T>,
  ): Promise<T>;
}
