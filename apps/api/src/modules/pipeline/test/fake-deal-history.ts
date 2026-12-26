import type { NewAccountEvent } from "@modules/activity/domain/entity/account-event.entity";
import type { IDealHistory } from "@modules/pipeline/domain/provider/deal-history.interface";

/** Runs each write as it comes and keeps what was recorded, in order. */
export function fakeDealHistory() {
  const events: NewAccountEvent[] = [];
  const history: IDealHistory = {
    atomic: (run) => run(),
    record: async (recorded) => {
      events.push(...[recorded].flat());
    },
  };
  return { history, events };
}
