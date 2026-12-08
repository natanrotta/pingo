import { i18n } from "@shared/i18n";
import { mockUserRepository } from "@test/mocks";
import { AccountLanguageService } from "./account-language.service";

describe("AccountLanguageService", () => {
  it("reads the account's language once and falls back to pt-BR", async () => {
    const users = mockUserRepository();
    users.findAccountLanguage
      .mockResolvedValueOnce("en")
      .mockResolvedValueOnce(null);
    const service = new AccountLanguageService(users);

    expect(await service.of("a")).toBe("en");
    expect(await service.of("a")).toBe("en");
    expect(await service.of("b")).toBe("pt-BR");
    expect(users.findAccountLanguage).toHaveBeenCalledTimes(2);
  });

  it("translates an action's text in that language", async () => {
    // The files load after the first import.
    await i18n.loadNamespaces("actions");
    const users = mockUserRepository();
    users.findAccountLanguage.mockResolvedValue("en");
    const t = await new AccountLanguageService(users).translator("a");

    expect(t("pending.answer")).toMatch(/approval/iu);
  });
});
