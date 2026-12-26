import { type Page, type Locator } from "@playwright/test";

type LanguageCode = "pt-BR" | "en" | "es";

/** Profile and language preferences in Settings. */
export class ProfilePage {
  readonly page: Page;
  readonly pageTitle: Locator;
  readonly fullNameInput: Locator;
  readonly saveButton: Locator;
  readonly changePasswordButton: Locator;

  constructor(page: Page) {
    this.page = page;
    this.pageTitle = page.getByRole("heading", {
      level: 1,
      name: /^configurações$|^settings$/i,
    });
    this.fullNameInput = page.getByRole("textbox", { name: /^nome$|^name$/i });
    this.saveButton = page.getByRole("button", { name: /^salvar$|^save$/i });
    this.changePasswordButton = page.getByRole("button", {
      name: /alterar senha|change password/i,
    });
  }

  async goto() {
    await this.page.goto("/settings");
  }

  async selectLanguage(code: LanguageCode) {
    await this.page
      .getByRole("button", { name: /preferências|preferences/i })
      .click();
    await this.page
      .getByRole("combobox", { name: /idioma|language/i })
      .selectOption(code);
  }

  async fillFullName(value: string) {
    await this.fullNameInput.fill(value);
  }

  async save() {
    await this.saveButton.click();
  }

  toast(pattern: RegExp): Locator {
    return this.page.getByTestId("toast").filter({ hasText: pattern });
  }

  async requestPasswordReset() {
    await this.changePasswordButton.click();
  }
}
