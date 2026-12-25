import type {
  AccountEventType,
  AgentWorkSubjectType,
  PlatformFeature,
} from "@pingo/shared-types";

/** What a work is about. */
export interface WorkSubject {
  type: AgentWorkSubjectType;
  id: string;
}

/** The line its deliveries wait in: one subject never holds another. */
export const workLine = ({ type, id }: WorkSubject): string => `${type}:${id}`;

/** The state a work is in, as it is kept. */
export const WAITING_STATUSES = ["gathering", "held", "queued"] as const;
export const OUT_STATUSES = ["sending", "delivered"] as const;
export type AgentWorkState =
  | (typeof WAITING_STATUSES)[number]
  | (typeof OUT_STATUSES)[number]
  | "done"
  | "no_answer"
  | "failed"
  | "discarded";

export interface WaitingWork {
  id: string;
  subject: WorkSubject;
  /** Takes no more events: it was given before, or it is the answer to a
   *  request. */
  isClosed: boolean;
  /** Given only as it was read: an event that comes meanwhile changes it. */
  eventCount: number;
  /** Of all its events, each once, in order. */
  eventTypes: AccountEventType[];
}

/** The queue of one agent at a moment. */
export interface AgentQueueState {
  /** Whose view it is: only what they read is due. */
  modules: readonly PlatformFeature[];
  /** What is due, in the order it goes. */
  due: WaitingWork[];
  /** When the next one is, of those that still wait. */
  nextDueAt: Date | null;
  /** What the agent has now. */
  out: WorkSubject[];
  /** What it was given in the last hour of the subjects that are due. */
  given: { subject: WorkSubject; at: Date }[];
}

export interface AgentQueueLimits {
  /** Subjects with the agent at once. */
  parallel: number;
  /** Works of a subject in an hour. */
  brake: number;
}

export interface DispatchPlan {
  give: WaitingWork[];
  hold: { id: string; until: Date }[];
  /** When to look again; null when only something new changes it. */
  nextAt: Date | null;
}

export const BRAKE_WINDOW_MS = 60 * 60 * 1000;

/** Each mass operation is a subject of its own: together they are one, or two
 *  agents that answer each other with them would never stop. */
const brakeKey = (subject: WorkSubject): string =>
  subject.type === "batch" ? "batch" : workLine(subject);

/**
 * What goes to an agent now. One work of a subject at a time, so two answers
 * never cross; a few subjects at once; and a subject that already went too
 * often in the last hour waits until the hour has room, which is what stops
 * two agents that wake each other. The answer to a request is its own and
 * happens once: neither limit is for it.
 */
export function planDispatch(
  { due, nextDueAt, out, given }: Omit<AgentQueueState, "modules">,
  { parallel, brake }: AgentQueueLimits,
  now: Date,
): DispatchPlan {
  const busy = new Set(out.map(workLine));
  let room = parallel - out.filter(({ type }) => type !== "action").length;
  const times = new Map<string, number[]>();
  for (const { subject, at } of given) {
    const key = brakeKey(subject);
    times.set(key, [...(times.get(key) ?? []), at.getTime()]);
  }
  const plan: DispatchPlan = { give: [], hold: [], nextAt: nextDueAt };
  for (const work of due) {
    const line = workLine(work.subject);
    // It goes when the one the agent has comes back.
    if (busy.has(line)) continue;
    if (work.subject.type !== "action") {
      const key = brakeKey(work.subject);
      const past = (times.get(key) ?? []).sort((a, b) => a - b);
      // What went before was already counted, and may go again.
      if (!work.isClosed && past.length >= brake) {
        const until = new Date(past[past.length - brake]! + BRAKE_WINDOW_MS);
        plan.hold.push({ id: work.id, until });
        if (!plan.nextAt || until < plan.nextAt) plan.nextAt = until;
        continue;
      }
      if (room <= 0) continue;
      room--;
      times.set(key, [...past, now.getTime()]);
    }
    busy.add(line);
    plan.give.push(work);
  }
  return plan;
}
