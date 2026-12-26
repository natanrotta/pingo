/** What a client asks itself before it lets a model call a tool. A wrong one
 *  costs: a client may skip its confirmation, or ask for it every time. */
export interface ToolHints {
  /** Deletes, or stops something for good: no other call brings it back. */
  destructive: boolean;
  /** Called again with the same arguments, it changes nothing more. */
  idempotent: boolean;
  /** Goes out of Pingo: to a person, or to a channel. */
  openWorld: boolean;
}

/** It only reads what Pingo has. */
export const READS: ToolHints = {
  destructive: false,
  idempotent: true,
  openWorld: false,
};
/** Each call makes one more. */
export const ADDS: ToolHints = {
  destructive: false,
  idempotent: false,
  openWorld: false,
};
/** Leaves something in the state the call says. */
export const SETS: ToolHints = READS;
export const REMOVES: ToolHints = {
  destructive: true,
  idempotent: true,
  openWorld: false,
};
/** Each call reaches a person again. */
export const SENDS: ToolHints = {
  destructive: false,
  idempotent: false,
  openWorld: true,
};
