export type WorkClass = "imports" | "exports" | "reports";
export interface WorkCapacity {
  run<T>(
    accountId: string,
    kind: WorkClass,
    work: () => Promise<T>,
  ): Promise<T>;
}
