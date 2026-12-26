import { type Page, type Locator } from "@playwright/test";

/** The Sandbox tab of a device, including the live message preview. */
export class SandboxPage {
  readonly page: Page;
  readonly pageTitle: Locator;
  readonly offlineNotice: Locator;
  readonly typeSelect: Locator;
  readonly phoneInput: Locator;
  readonly phoneInvalid: Locator;
  readonly phoneNotOnWhatsApp: Locator;
  readonly groupMode: Locator;
  readonly groupSelect: Locator;
  readonly textArea: Locator;
  readonly chooseImageButton: Locator;
  readonly captionInput: Locator;
  readonly countInput: Locator;
  readonly sendButton: Locator;
  readonly preview: Locator;
  readonly previewEmpty: Locator;
  readonly readReceipts: Locator;

  constructor(page: Page) {
    this.page = page;
    this.pageTitle = page.getByRole("heading", {
      level: 2,
      name: /enviar teste|send a test/i,
    });
    this.offlineNotice = page.getByText(
      /está offline\. conecte o dispositivo para enviar|is offline\. connect the device to send/i,
    );
    this.typeSelect = page.getByRole("combobox", {
      name: /tipo de envio|kind of message/i,
    });
    this.phoneInput = page.getByRole("textbox", {
      name: /^destino$|^recipient$/i,
    });
    const phoneField = page.getByRole("group").filter({ has: this.phoneInput });
    this.phoneInvalid = phoneField.getByText(
      /informe um número com ddd|enter a number with its area code/i,
    );
    this.phoneNotOnWhatsApp = phoneField.getByText(
      /este número não está no whatsapp|this number is not on whatsapp/i,
    );
    this.groupMode = page.getByRole("radio", { name: /^grupo$|^group$/i });
    this.groupSelect = page.getByRole("combobox", {
      name: /grupo de destino|recipient group/i,
    });
    this.textArea = page.getByRole("textbox", {
      name: /^mensagem$|^message$/i,
    });
    this.chooseImageButton = page.getByRole("button", {
      name: /escolher imagem|choose an image/i,
    });
    this.captionInput = page.getByRole("textbox", {
      name: /^legenda|^caption/i,
    });
    this.countInput = page.getByLabel(/quantidade|quantity/i);
    this.sendButton = page.getByRole("button", {
      name: /^enviar teste$|^send test$/i,
    });
    this.preview = page.getByRole("log", {
      name: /prévia do envio|send preview/i,
    });
    this.previewEmpty = this.preview.getByText(
      /nenhum envio ainda|nothing sent yet/i,
    );
    this.readReceipts = this.preview.getByRole("img", {
      name: /^lida$|^read$/i,
    });
  }

  async goto(deviceId: string) {
    await this.page.goto(`/devices/${deviceId}?tab=sandbox`);
  }

  async chooseImage(file: { name: string; mimeType: string; buffer: Buffer }) {
    const [chooser] = await Promise.all([
      this.page.waitForEvent("filechooser"),
      this.chooseImageButton.click(),
    ]);
    await chooser.setFiles(file);
  }

  async selectGroup(groupJid: string) {
    await this.groupSelect.selectOption(groupJid);
  }

  async fillPhone(value: string) {
    await this.phoneInput.fill(value);
  }

  async fillText(value: string) {
    await this.textArea.fill(value);
  }

  async setCount(value: number) {
    await this.countInput.fill(String(value));
  }

  async send() {
    await this.sendButton.click();
  }
}
