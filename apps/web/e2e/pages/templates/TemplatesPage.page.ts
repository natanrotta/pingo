import { type Page, type Locator } from "@playwright/test";

const FILTER_LABELS = {
  status: /^status:/i,
  language: /^(idioma|language):/i,
};

/** Page Object for `/templates`: the device, the import and the list. */
export class TemplatesPage {
  readonly page: Page;
  readonly pageTitle: Locator;
  readonly deviceFilter: Locator;
  readonly syncButton: Locator;
  readonly searchInput: Locator;
  readonly noResultsState: Locator;
  readonly noDeviceState: Locator;
  readonly goToDevicesButton: Locator;
  readonly syncing: Locator;
  readonly synced: Locator;
  readonly syncFailedTitle: Locator;

  constructor(page: Page) {
    this.page = page;
    this.pageTitle = page.getByRole("heading", {
      level: 1,
      name: /^modelos$|^templates$/i,
    });
    this.deviceFilter = page.getByRole("button", {
      name: /^(dispositivo|device):/i,
    });
    this.syncButton = page.getByRole("button", {
      name: /^sincronizar modelos$|^sync templates$/i,
    });
    this.searchInput = page.getByRole("textbox", {
      name: /buscar modelo|search template/i,
    });
    this.noResultsState = page.getByText(
      /nenhum modelo encontrado|no template found/i,
    );
    this.noDeviceState = page.getByText(
      /^nenhum dispositivo oficial$|^no official device$/i,
    );
    this.goToDevicesButton = page.getByRole("button", {
      name: /ir para dispositivos|go to devices/i,
    });
    this.syncing = page.getByText(/^sincronizando|^syncing/i);
    this.synced = page.getByText(/^sincronizado em|^synced on/i);
    this.syncFailedTitle = page
      .getByRole("status")
      .getByText(/^a sincronização falhou$|^the sync failed$/i);
  }

  async goto(deviceId?: string) {
    await this.page.goto(
      deviceId ? `/templates?device=${deviceId}` : "/templates",
    );
  }

  template(name: string): Locator {
    return this.page.getByText(name, { exact: true });
  }

  async filterBy(filter: keyof typeof FILTER_LABELS, option: RegExp) {
    const name = FILTER_LABELS[filter];
    await this.page.getByRole("button", { name }).click();
    // A previous menu may still be closing and contain the same "All" choice.
    await this.page
      .getByRole("menu", { name })
      .getByRole("menuitemradio", { name: option })
      .click();
  }

  async search(term: string) {
    await this.searchInput.fill(term);
  }
}
