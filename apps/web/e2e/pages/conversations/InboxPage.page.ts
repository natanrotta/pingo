import { type Page, type Locator } from "@playwright/test";

/** Page Object for `/inbox` (Conversations module): the list, the open
 *  conversation and the reply. */
export class InboxPage {
  readonly page: Page;
  readonly deviceFilter: Locator;
  readonly thread: Locator;
  readonly replyInput: Locator;
  readonly sendButton: Locator;
  readonly retryButton: Locator;
  readonly blockedNotice: Locator;

  // Official chats only
  readonly windowTimer: Locator;
  readonly windowClosedTitle: Locator;
  readonly attachButton: Locator;
  readonly uploadProgress: Locator;
  readonly cancelUploadButton: Locator;
  readonly chooseTemplateButton: Locator;
  readonly templateModal: Locator;
  readonly sendTemplateButton: Locator;

  constructor(page: Page) {
    this.page = page;
    this.deviceFilter = page.getByRole("button", {
      name: /^(filtros|filters)/i,
    });
    this.thread = page.getByRole("log");
    this.replyInput = page.getByRole("textbox", {
      name: /^mensagem$|^message$/i,
    });
    this.sendButton = page.getByRole("button", {
      name: /^enviar$|^send$/i,
    });
    this.retryButton = this.thread.getByRole("button", {
      name: /tentar novamente|try again|retry/i,
    });
    this.blockedNotice = page.getByText(
      /este número não pode enviar agora|this number cannot send now/i,
    );

    this.windowTimer = page.getByTestId("window-indicator");
    this.windowClosedTitle = page.getByTestId("closed-window-bar");
    this.attachButton = page.getByRole("button", {
      name: /^anexar$|^attach$/i,
    });
    this.uploadProgress = page.getByRole("progressbar");
    this.cancelUploadButton = page.getByRole("button", {
      name: /remover arquivo|remove file/i,
    });
    this.chooseTemplateButton = this.windowClosedTitle.getByRole("button", {
      name: /^escolher modelo$|^choose a template$/i,
    });
    this.templateModal = page.getByTestId("app-modal");
    this.sendTemplateButton = this.templateModal.getByRole("button", {
      name: /^enviar modelo$|^send template$/i,
    });
  }

  async goto() {
    await this.page.goto("/inbox");
  }

  async openChat(name: string) {
    await this.page.getByRole("option", { name }).click();
  }

  async filterByDevice(name: string) {
    await this.deviceFilter.click();
    const panel = this.page.getByTestId("inbox-filter-panel");
    await panel.getByRole("button", { name: /^(dispositivo|device)/i }).click();
    await panel.getByRole("button", { name, exact: true }).click();
    await this.page.keyboard.press("Escape");
  }

  /** Opens the file picker of the composer, as a person does. */
  async attach(file: { name: string; mimeType: string; buffer: Buffer }) {
    const chooser = this.page.waitForEvent("filechooser");
    await this.attachButton.click();
    await (await chooser).setFiles(file);
  }

  /** The message that has this text. */
  messageWith(text: string | RegExp): Locator {
    return this.thread.getByTestId("chat-row").filter({ hasText: text });
  }

  async chooseTemplate(name: string) {
    await this.templateModal.getByRole("button", { name }).click();
  }

  async fillTemplateVariable(name: RegExp, value: string) {
    await this.templateModal.getByRole("textbox", { name }).fill(value);
  }

  /** The chats of a device, by its name. In the list: the filter has it too. */
  chatOf(device: string): Locator {
    return this.page.getByRole("option", { name: new RegExp(`· ${device}`) });
  }

  async scrollToOldest() {
    await this.thread.evaluate((element) => {
      element.scrollTop = 0;
    });
  }

  /** Enter sends (Shift+Enter breaks the line). */
  async reply(text: string) {
    await this.replyInput.fill(text);
    await this.replyInput.press("Enter");
  }
}
