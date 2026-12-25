import {
  channelsFor,
  isFeatureActive,
  PLATFORM_FEATURES,
  type PlatformFeature,
} from "@pingo/shared-types";
import { prisma } from "@core/database/prisma/prisma-client";
import type { WorkSubject } from "@modules/ai-actions/domain/value-object/agent-dispatch";

const contact = { select: { name: true, deleted_at: true } };

const nameOf = (
  row: { name: string | null; deleted_at: Date | null } | null | undefined,
): string | null => (row && !row.deleted_at ? row.name : null);

/** What each subject is called now, by id: a work keeps only ids. One that was
 *  deleted has no name any more, and neither has one of a module or a channel
 *  the reader does not have. */
export async function labelsOfWorks(
  accountId: string,
  subjects: WorkSubject[],
  modules: readonly PlatformFeature[] = PLATFORM_FEATURES,
): Promise<Map<string, string | null>> {
  const mine = (type: WorkSubject["type"], module: PlatformFeature) => ({
    account_id: accountId,
    id: {
      in: isFeatureActive(modules, module)
        ? subjects.filter((s) => s.type === type).map(({ id }) => id)
        : [],
    },
  });
  const [deals, contacts, chats, actions, devices] = await Promise.all([
    prisma.deal.findMany({
      where: mine("deal", "PIPELINE"),
      select: { id: true, contact },
    }),
    prisma.contact.findMany({
      where: { ...mine("contact", "CONTACTS"), deleted_at: null },
      select: { id: true, name: true },
    }),
    prisma.chat.findMany({
      where: {
        ...mine("chat", "INBOX"),
        deleted_at: null,
        device: { type: { in: channelsFor(modules) } },
      },
      select: { id: true, name: true, contact },
    }),
    prisma.ai_action.findMany({
      where: mine("action", "AI_ACTIONS"),
      select: { id: true, title: true },
    }),
    prisma.device.findMany({
      where: { ...mine("device", "INBOX"), type: { in: channelsFor(modules) } },
      select: { id: true, name: true },
    }),
  ]);
  return new Map([
    ...deals.map((deal) => [deal.id, nameOf(deal.contact)] as const),
    ...contacts.map(({ id, name }) => [id, name] as const),
    ...chats.map(
      (chat) => [chat.id, nameOf(chat.contact) ?? chat.name] as const,
    ),
    ...actions.map(({ id, title }) => [id, title] as const),
    ...devices.map(({ id, name }) => [id, name] as const),
  ]);
}
