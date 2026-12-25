/** Erases what a deleted template left on the records, in turns, after the
 *  request. */
export interface ICustomFieldErasureQueue {
  run(accountId: string, templateId: string, runAt?: Date): Promise<void>;
}
