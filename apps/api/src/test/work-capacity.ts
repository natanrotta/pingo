import type { WorkCapacity } from "@shared/provider/work-capacity";
export const availableCapacity: WorkCapacity = {
  run: (_account, _kind, work) => work(),
};
