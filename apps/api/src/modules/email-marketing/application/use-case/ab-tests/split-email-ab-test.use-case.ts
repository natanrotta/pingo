import { randomInt } from "node:crypto";
import { inject, injectable } from "tsyringe";
import type { EmailAbSplitDTO } from "@pingo/shared-types";
import { DI_TOKENS } from "@core/container/tokens";
import type { EmailAudience } from "@modules/email-marketing/application/dto/email-campaign.dto";
import { resolveAudience } from "@modules/email-marketing/application/service/campaign-audience.service";
import {
  emailAbTestNotFound,
  emailCampaignInvalidState,
} from "@modules/email-marketing/application/service/email-errors";
import type { IEmailAudience } from "@modules/email-marketing/domain/provider/email-audience.interface";
import type {
  IEmailCampaignsRepository,
  RecipientData,
} from "@modules/email-marketing/domain/repository/email-campaigns-repository.interface";

/** Fisher–Yates, so who lands in which letter is not the contacts' order. */
export function shuffled<T>(items: T[], random = randomInt): T[] {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    const j = random(i + 1);
    [out[i], out[j]] = [out[j] as T, out[i] as T];
  }
  return out;
}

/** `total` in `parts` sizes that differ by one at most, the larger ones
 *  first. */
export function evenSizes(total: number, parts: number): number[] {
  const base = Math.floor(total / parts);
  const rest = total % parts;
  return Array.from({ length: parts }, (_, i) => base + (i < rest ? 1 : 0));
}

/**
 * "Dividir este público entre as variações do teste": the audience, drawn at
 * random, in equal parts among the test's DRAFT variations only (a variation
 * that left DRAFT keeps its audience, and its contacts are left out); the
 * rest of the division goes to the first letters.
 */
@injectable()
export class SplitEmailAbTestUseCase {
  constructor(
    @inject(DI_TOKENS.EmailCampaignsRepository)
    private readonly campaigns: IEmailCampaignsRepository,
    @inject(DI_TOKENS.EmailAudience)
    private readonly audience: IEmailAudience,
  ) {}

  async execute(
    accountId: string,
    abTestId: string,
    dto: EmailAudience,
  ): Promise<EmailAbSplitDTO> {
    const variations = await this.campaigns.findVariations(accountId, abTestId);
    const first = variations[0];
    if (!first) throw emailAbTestNotFound();
    const drafts = variations.flatMap((variation) =>
      variation.status === "DRAFT" && variation.abTest
        ? [{ id: variation.id, label: variation.abTest.label }]
        : [],
    );
    if (drafts.length === 0) throw emailCampaignInvalidState(first.status);

    const resolved = await resolveAudience(
      this.audience,
      this.campaigns,
      accountId,
      dto,
      { id: abTestId, except: drafts.map((draft) => draft.id) },
    );
    const pool = shuffled(resolved.recipients);
    const sizes = evenSizes(pool.length, drafts.length);
    const audiences = new Map<string, RecipientData[]>();
    let start = 0;
    const split = drafts.map((draft, i) => {
      const part = pool.slice(start, start + (sizes[i] ?? 0));
      start += part.length;
      audiences.set(draft.id, part);
      return {
        campaignId: draft.id,
        label: draft.label,
        recipients: part.length,
      };
    });
    await this.campaigns.replaceTestAudiences(accountId, audiences);
    return {
      variations: split,
      inOtherVariation: resolved.inOtherVariation,
      withoutEmail: resolved.withoutEmail,
    };
  }
}
