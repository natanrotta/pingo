import type { EmailCampaignPauseReason } from "@pingo/shared-types";
import { appendAccountEvents } from "@core/database/append-account-event";
import type { Prisma } from "@generated/prisma/client";
import type { AccountEventFact } from "@modules/activity/domain/entity/account-event.entity";
import {
  type ChangeOrigin,
  SYSTEM_ORIGIN,
} from "@modules/activity/domain/value-object/actor";

type Change =
  | { to: "started"; resumed: boolean }
  | { to: "paused"; reason: EmailCampaignPauseReason }
  | { to: "completed" };

const factOf = (campaignName: string, change: Change): AccountEventFact => {
  switch (change.to) {
    case "started":
      return {
        type: "email_campaign.started",
        payload: { campaignName, resumed: change.resumed },
      };
    case "paused":
      return {
        type: "email_campaign.paused",
        payload: { campaignName, reason: change.reason },
      };
    case "completed":
      return { type: "email_campaign.completed", payload: { campaignName } };
  }
};

/** Tells the account's log what became of its campaigns, in the transaction
 *  that changed them. */
export async function tellCampaigns(
  tx: Prisma.TransactionClient,
  accountId: string,
  campaigns: { id: string; name: string }[],
  change: Change,
  origin: ChangeOrigin = SYSTEM_ORIGIN,
): Promise<void> {
  if (campaigns.length === 0) return;
  await appendAccountEvents(
    tx,
    campaigns.map(({ id, name }) => ({
      ...factOf(name, change),
      accountId,
      campaignId: id,
      origin,
    })),
  );
}
