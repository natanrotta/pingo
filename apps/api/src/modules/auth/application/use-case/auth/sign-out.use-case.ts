import { inject, injectable } from "tsyringe";
import { DI_TOKENS } from "@core/container/tokens";
import type { SessionStore } from "../../../domain/repository/session-store";
@injectable()
export class SignOutUseCase {
  constructor(
    @inject(DI_TOKENS.SessionStore) private readonly sessions: SessionStore,
  ) {}
  async execute(userId: string, id?: string) {
    if (id) await this.sessions.revoke(id, userId);
  }
}
