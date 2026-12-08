import {
  CrmEventRecorder,
  type CrmEventJob,
} from "@modules/pipeline/application/service/crm-event-recorder";
import {
  mockErrorReporter,
  mockJobQueue,
  mockLoggerProvider,
} from "@test/mocks";

/** The real recorder over a queue that only keeps what was asked: `jobs()`
 *  are the events recorded so far, in order. */
export function fakeCrmEventRecorder() {
  const queue = mockJobQueue();
  const logger = mockLoggerProvider();
  const reporter = mockErrorReporter();
  const history = new CrmEventRecorder(queue, logger, reporter);
  const calls = () =>
    queue.enqueue.mock.calls as [string, CrmEventJob, { key: string }][];
  return {
    history,
    queue,
    logger,
    reporter,
    calls,
    jobs: (): CrmEventJob[] => calls().map(([, job]) => job),
  };
}
