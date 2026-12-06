import { STORAGE_KEYS } from "@/shared/constants/storageKeys";

/** The origin opened last in this browser, so `/pipeline` opens it again.
 *  Session-scoped: a sign-out forgets it. */
export function readLastPipelineId(): string | null {
  try {
    return localStorage.getItem(STORAGE_KEYS.lastPipeline);
  } catch {
    return null;
  }
}

export function rememberPipelineId(id: string | null): void {
  try {
    if (id) localStorage.setItem(STORAGE_KEYS.lastPipeline, id);
    else localStorage.removeItem(STORAGE_KEYS.lastPipeline);
  } catch {
    // Private mode or a full quota: the first origin opens instead.
  }
}
