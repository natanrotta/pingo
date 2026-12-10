import { vi } from "vitest";
import type { CloseHandoffsUseCase } from "@modules/ai-actions/application/use-case/actions";

/** For specs of whoever gives work to the user: no handoff waits for it. */
export const noHandoffs = (): CloseHandoffsUseCase =>
  ({ execute: vi.fn(async () => 0) }) as unknown as CloseHandoffsUseCase;
