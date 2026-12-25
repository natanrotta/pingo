import type { NewAccountEvent } from "@modules/activity/domain/entity/account-event.entity";

/** A deal's write and the events that tell it: one transaction. */
export interface IDealHistory {
  /** What `run` writes through the repositories of this module, and records
   *  here, is saved together or not at all. No network call inside. */
  atomic<T>(run: () => Promise<T>): Promise<T>;
  /** Only inside `atomic`. */
  record(events: NewAccountEvent | NewAccountEvent[]): Promise<void>;
}
