import { createHmac, randomInt, randomUUID } from "node:crypto";
import { inject, injectable } from "tsyringe";
import { DI_TOKENS } from "@core/container/tokens";
import { BadRequestError } from "@shared/error";
import type { AppConfig, IMailProvider } from "@shared/provider";
import type { User } from "@modules/user/domain/entity/user.entity";
import type { IUserRepository } from "@modules/user/domain/repository/user-repository.interface";
import type {
  LoginChallengeStore,
  ChallengeSubject,
} from "../../domain/repository/login-challenge";
const labels = {
  "pt-BR": "Seu código de acesso ao Pingo",
  en: "Your Pingo login code",
  es: "Tu código de acceso a Pingo",
};
@injectable()
export class LoginCode {
  constructor(
    @inject(DI_TOKENS.LoginChallenge) private store: LoginChallengeStore,
    @inject(DI_TOKENS.UserRepository) private users: IUserRepository,
    @inject(DI_TOKENS.MailProvider) private mail: IMailProvider,
    @inject(DI_TOKENS.AppConfig) private config: AppConfig,
  ) {}
  private hash(id: string, code: string) {
    return createHmac("sha256", this.config.JWT_SECRET)
      .update("login:" + id + ":" + code)
      .digest("hex");
  }
  private async active(subject: ChallengeSubject | null) {
    const user = subject && (await this.users.findById(subject.userId));
    if (
      !subject ||
      !user?.isActive ||
      !user.password ||
      !user.emailVerified ||
      user.tokenVersion !== subject.version
    )
      throw new BadRequestError("Invalid or expired code");
    return user;
  }
  async send(user: User, previous?: string) {
    if (!user.emailVerified)
      throw new BadRequestError("Confirm your email first");
    const challengeId = previous ?? randomUUID();
    const pin = String(randomInt(1000000)).padStart(6, "0");
    const expiresAt = await this.store.issue(
      { userId: user.id, version: user.tokenVersion },
      challengeId,
      this.hash(challengeId, pin),
      !!previous,
    );
    const subject =
      labels[user.language as keyof typeof labels] ?? labels["pt-BR"];
    const text = subject + " · " + pin;
    try {
      await this.mail.send({
        to: user.email,
        subject,
        text,
        html: "<p>" + text + "</p>",
      });
    } catch (error) {
      await this.store.deliveryFailed(challengeId, this.hash(challengeId, pin));
      throw error;
    }
    return {
      challengeId,
      expiresAt: expiresAt.toISOString(),
      email: user.email.replace(/^(.).*@/, "$1***@"),
    };
  }
  async resend(id: string) {
    return this.send(await this.active(await this.store.subject(id)), id);
  }
  verify(id: string, code: string) {
    return this.store
      .consume(id, this.hash(id, code))
      .then((subject) => this.active(subject));
  }
}
