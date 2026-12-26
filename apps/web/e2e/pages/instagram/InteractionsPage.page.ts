import type { Page, Locator } from "@playwright/test";
import { InboxPage } from "../conversations/InboxPage.page";

const PUBLIC_REPLY = /responder em público|reply in public/i;
const PRIVATE_REPLY = /responder no privado|reply in private/i;

/** An Instagram conversation. Post actions belong to each message's menu. */
export class InteractionsPage extends InboxPage {
  readonly replyModal: Locator;
  readonly answer: Locator;
  readonly submit: Locator;
  readonly counter: Locator;
  readonly tooLong: Locator;
  readonly publicReply: Locator;
  readonly privateReply: Locator;

  constructor(page: Page) {
    super(page);
    this.publicReply = page.getByRole("menuitem", { name: PUBLIC_REPLY });
    this.privateReply = page.getByRole("menuitem", { name: PRIVATE_REPLY });
    this.replyModal = page.getByRole("dialog");
    this.answer = this.replyModal.getByRole("textbox", {
      name: /responder|reply/i,
    });
    this.submit = this.replyModal.getByRole("button", {
      name: /^enviar$|^send$/i,
    });
    this.counter = this.replyModal.getByText(
      /\d+\/\d+ (bytes|caracteres|characters)/i,
    );
    this.tooLong = this.replyModal.getByText(
      /use até \d+ bytes|use up to \d+ bytes/i,
    );
  }

  async openMenu(text: string) {
    const message = this.messageWith(text);
    await message.hover();
    await message
      .getByRole("button", { name: /mais ações|more actions/i })
      .click();
  }

  async filterInstagram() {
    await this.deviceFilter.click();
    const panel = this.page.getByTestId("inbox-filter-panel");
    await panel.getByRole("button", { name: /^(canal|channel)/i }).click();
    await panel.getByRole("button", { name: /^Instagram$/i }).click();
    await this.page.keyboard.press("Escape");
  }

  async sendReply(text: string) {
    await this.answer.fill(text);
    await this.submit.click();
  }
}
