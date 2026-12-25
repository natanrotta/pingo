/** Takes the last version of a template to the records that have an earlier
 *  one, in turns, after the request. */
export interface ICustomFieldRolloutQueue {
  /** `failures`: the turns that failed in a row before this one. */
  run(
    accountId: string,
    templateId: string,
    runAt?: Date,
    failures?: number,
  ): Promise<void>;
}
