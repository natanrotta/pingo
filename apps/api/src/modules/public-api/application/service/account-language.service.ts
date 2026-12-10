import { inject, injectable, singleton } from "tsyringe";
import { DI_TOKENS } from "@core/container/tokens";
import type { IUserRepository } from "@modules/user/domain/repository/user-repository.interface";
import { i18n } from "@shared/i18n";
import { MemoCache } from "@shared/util/memo-cache";

export type Translate = (
  key: string,
  params?: Record<string, unknown>,
) => string;

const FALLBACK = "pt-BR";

/**
 * The language an account reads in. What an agent does is written for the
 * account's user (the history, an approval, a WhatsApp notice), whatever
 * language the agent speaks.
 */
@singleton()
@injectable()
export class AccountLanguageService {
  // A changed language shows in new actions within minutes.
  private readonly languages = new MemoCache<string>({
    ttlMs: 5 * 60_000,
    maxEntries: 2000,
  });

  constructor(
    @inject(DI_TOKENS.UserRepository)
    private readonly users: IUserRepository,
  ) {}

  of(accountId: string): Promise<string> {
    return this.languages.get(
      accountId,
      async () => (await this.users.findAccountLanguage(accountId)) ?? FALLBACK,
    );
  }

  /** The texts of the actions (`actions.json`), in the account's language. */
  async translator(accountId: string): Promise<Translate> {
    const language = await this.of(accountId);
    return (key, params) =>
      i18n.t(`actions:${key}`, { lng: language, ...params });
  }
}
