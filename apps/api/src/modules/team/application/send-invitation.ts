import { randomBytes } from "node:crypto";
import type { AppConfig, IMailProvider } from "@shared/provider";
import type { Actor, Invite } from "../domain/invitation";
export class SendInvitation {
  constructor(
    private readonly store: {
      deliveryFailed(token: string): Promise<void>;
      invite(actor: Actor, input: Invite, token: string): Promise<void>;
    },
    private readonly mail: IMailProvider,
    private readonly config: AppConfig,
  ) {}
  async execute(actor: Actor, input: Invite) {
    const token = randomBytes(32).toString("base64url");
    const url = new URL(this.config.FRONTEND_URL);
    url.hash = "invite=" + token;
    const subject = "Convite para uma conta no Pingo";
    const text = "Entre com este e-mail para revisar o convite em até 7 dias.";
    await this.store.invite(actor, input, token);
    try {
      await this.mail.send({
        to: input.email,
        subject,
        text: text + " " + url.href,
        html:
          "<p>" + text + '</p><a href="' + url.href + '">Revisar convite</a>',
      });
    } catch (error) {
      await this.store.deliveryFailed(token);
      throw error;
    }
  }
}
