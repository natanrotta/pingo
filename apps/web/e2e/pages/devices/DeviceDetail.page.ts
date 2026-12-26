import { type Page, type Locator } from "@playwright/test";

type WebhookField =
  | "onConnect"
  | "onDisconnect"
  | "onReceive"
  | "onMessageStatus"
  | "onSend"
  | "onComment"
  | "onMention";

const WEBHOOK_FIELD_LABELS: Record<WebhookField, RegExp> = {
  onConnect: /ao conectar|on connect/i,
  onDisconnect: /ao desconectar|on disconnect/i,
  onReceive: /ao receber|when a message arrives/i,
  onMessageStatus: /status da mensagem|message status/i,
  onSend: /ao enviar|when a message is sent/i,
  onComment: /ao receber comentário|on comment/i,
  onMention: /ao ser mencionado|on mention/i,
};

/** A single device's `/devices/:id` detail: status/actions header, the
 *  per-event webhooks section (one save per row), the inline QR pairing panel and the
 *  delete confirm dialog. */
export class DeviceDetailPage {
  readonly page: Page;
  /** The breadcrumb link, in the page header (the rail has its own link). */
  readonly devicesBreadcrumb: Locator;
  readonly connectButton: Locator;
  readonly disconnectButton: Locator;
  readonly deleteButton: Locator;

  // Official devices only
  readonly setupTitle: Locator;
  readonly reloginButton: Locator;
  readonly tokenRenewedToast: Locator;
  readonly accessLostTitle: Locator;
  // Instagram devices only
  readonly instagramAccessLostTitle: Locator;

  readonly qrGatewayDisabledTitle: Locator;
  readonly qrErrorText: Locator;
  readonly qrRetryButton: Locator;

  readonly webhooksTab: Locator;
  readonly webhooksSavedToast: Locator;
  readonly webhookInvalidUrlError: Locator;

  readonly waitingSection: Locator;
  readonly waitingToggle: Locator;
  readonly waitingRulesButton: Locator;
  readonly waitingUrlInput: Locator;
  readonly waitingMaxChatsInput: Locator;
  readonly waitingSaveButton: Locator;
  readonly waitingSavedToast: Locator;

  readonly confirmDialog: Locator;
  readonly confirmDeleteButton: Locator;
  readonly confirmCancelButton: Locator;

  constructor(page: Page) {
    this.page = page;
    this.devicesBreadcrumb = page
      .getByTestId("page-header")
      .getByRole("link", { name: /^dispositivos$|^devices$/i });
    this.connectButton = page.getByRole("button", {
      name: /^conectar$|^connect$/i,
    });
    this.disconnectButton = page.getByRole("button", {
      name: /^desconectar$|^disconnect$/i,
    });
    this.deleteButton = page.getByRole("button", {
      name: /^excluir$|^delete$/i,
    });

    this.setupTitle = page.getByText(
      /falta configurar o webhook na meta|the webhook still has to be set up at meta/i,
    );
    // The header and the access alert have their own Reconnect buttons.
    this.reloginButton = page
      .getByTestId("device-credentials")
      .getByRole("button", { name: /^reconectar$|^reconnect$/i });
    this.tokenRenewedToast = page.getByText(/^token renovado|^token renewed/i);
    this.accessLostTitle = page.getByText(
      /o pingo perdeu o acesso à meta|pingo lost its access to meta/i,
    );
    this.instagramAccessLostTitle = page.getByText(
      /o pingo perdeu o acesso ao instagram|pingo lost access to instagram/i,
    );

    this.qrGatewayDisabledTitle = page.getByText(
      /conexão indisponível neste ambiente|connection unavailable in this environment/i,
    );
    this.qrErrorText = page.getByText(
      /não foi possível iniciar a conexão|couldn't start the connection/i,
    );
    this.qrRetryButton = page.getByRole("button", {
      name: /tentar de novo|try again/i,
    });

    this.webhooksTab = page.getByRole("tab", { name: /webhooks/i });
    this.webhooksSavedToast = page.getByText(/URL salva|URL saved/i);
    this.webhookInvalidUrlError = page.getByText(
      /use uma url https válida|use a valid https url/i,
    );

    this.waitingSection = page.getByTestId("waiting-chats");
    this.waitingToggle = this.waitingSection.getByRole("checkbox", {
      name: /ligar o webhook programável|turn on the scheduled webhook/i,
    });
    this.waitingRulesButton = this.waitingSection.getByRole("button", {
      name: /como funciona|how it works/i,
    });
    this.waitingUrlInput = this.waitingSection.getByLabel(
      /^url do webhook$|^webhook url$/i,
    );
    this.waitingMaxChatsInput =
      this.waitingSection.getByLabel(/^ao juntar$|^after$/i);
    this.waitingSaveButton = this.waitingSection.getByTestId("save-button");
    this.waitingSavedToast = page.getByText(
      /aviso de conversas salvo|chats notification saved/i,
    );

    this.confirmDialog = page.getByRole("alertdialog");
    this.confirmDeleteButton = this.confirmDialog.getByRole("button", {
      name: /^excluir$|^delete$/i,
    });
    this.confirmCancelButton = this.confirmDialog.getByRole("button", {
      name: /^cancelar$|^cancel$/i,
    });
  }

  async goto(id: string): Promise<void> {
    await this.page.goto(`/devices/${id}`);
  }

  webhookRow(field: WebhookField): Locator {
    return this.page.getByTestId(`webhook-row-${field}`);
  }

  async fillWebhookUrl(field: WebhookField, value: string): Promise<void> {
    const row = this.webhookRow(field);
    await row.getByRole("button", { name: /adicionar URL|add URL/i }).click();
    await row
      .getByRole("textbox", { name: WEBHOOK_FIELD_LABELS[field] })
      .fill(value);
    await row.getByTestId("save-button").click();
  }

  async clickConnect(): Promise<void> {
    await this.connectButton.click();
  }

  async clickDelete(): Promise<void> {
    await this.deleteButton.click();
  }

  async confirmDelete(): Promise<void> {
    await this.confirmDeleteButton.click();
  }

  async cancelDelete(): Promise<void> {
    await this.confirmCancelButton.click();
  }
}
