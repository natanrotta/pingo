import {
  type Page,
  type Locator,
  type Download,
  expect,
} from "@playwright/test";

/** API tokens in /settings?tab=api. */
export class ApiTokenPage {
  readonly page: Page;
  readonly pageTitle: Locator;
  readonly newTokenButton: Locator;
  readonly nameInput: Locator;
  readonly allAgents: Locator;
  readonly selectedAgents: Locator;
  readonly agentChoices: Locator;
  readonly submitButton: Locator;
  readonly revealToken: Locator;
  readonly revealCopyButton: Locator;
  readonly revealCloseButton: Locator;
  readonly confirmDialog: Locator;
  readonly confirmConfirmButton: Locator;
  readonly confirmCancelButton: Locator;
  readonly downloadCollectionButton: Locator;

  constructor(page: Page) {
    this.page = page;
    this.pageTitle = page.getByRole("heading", {
      level: 2,
      name: /^api e mcp$|^api and mcp$/i,
    });
    this.newTokenButton = page.getByRole("button", {
      name: /^novo token$|^new token$/i,
    });
    const modal = page.getByRole("dialog");
    this.nameInput = modal.getByRole("textbox", { name: /^nome$|^name$/i });
    this.allAgents = modal.getByRole("radio", {
      name: /todos os agentes|all agents/i,
    });
    this.selectedAgents = modal.getByRole("radio", {
      name: /só os escolhidos|only the chosen ones/i,
    });
    this.agentChoices = modal.getByRole("group", {
      name: /^agentes$|^agents$/i,
    });
    this.submitButton = modal.getByRole("button", {
      name: /^criar token$|^create token$/i,
    });
    this.revealToken = modal.getByText(/^pgo_[0-9a-f]{40}$/);
    this.revealCopyButton = modal.getByRole("button", {
      name: /copiar token|copy token/i,
    });
    this.revealCloseButton = modal.getByRole("button", {
      name: /^concluir$|^done$/i,
    });

    this.confirmDialog = page.getByRole("alertdialog");
    this.confirmConfirmButton = this.confirmDialog.getByRole("button", {
      name: /^revogar$|^revoke$/i,
    });
    this.confirmCancelButton = this.confirmDialog.getByRole("button", {
      name: /^cancelar$|^cancel$/i,
    });

    this.downloadCollectionButton = page.getByRole("button", {
      name: /baixar collection|download collection/i,
    });
  }

  async goto() {
    await this.page.goto("/settings?tab=api");
  }

  rowByName(name: string): Locator {
    return this.page.getByRole("row").filter({ hasText: name });
  }

  async openCreate() {
    await this.newTokenButton.click();
    await expect(this.nameInput).toBeVisible();
  }

  /** Chakra overlays the native checkbox, so use its keyboard interaction. */
  async chooseAgent(name: string) {
    await this.agentChoices.getByRole("checkbox", { name }).press("Space");
  }

  async submitCreate() {
    await this.submitButton.click();
    await expect(this.revealToken).toBeVisible();
  }

  async closeReveal() {
    await this.revealCloseButton.click();
    await expect(this.revealToken).not.toBeVisible();
  }

  async clickRevoke(name: string) {
    await this.rowByName(name)
      .getByRole("button", { name: /^revogar |^revoke /i })
      .click();
    await expect(this.confirmDialog).toBeVisible();
  }

  async downloadCollection(): Promise<Download> {
    const [download] = await Promise.all([
      this.page.waitForEvent("download"),
      this.downloadCollectionButton.click(),
    ]);
    return download;
  }
}
