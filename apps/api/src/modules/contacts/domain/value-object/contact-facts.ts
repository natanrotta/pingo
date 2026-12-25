import type { TagDTO } from "@pingo/shared-types";
import type { AccountEventFact } from "@modules/activity/domain/entity/account-event.entity";
import type { Contact } from "../entity/contact.entity";

const eventLabel = ({ id, label }: TagDTO) => ({ id, label });

const missingIn = (tags: TagDTO[], others: TagDTO[]) =>
  tags
    .filter(({ id }) => !others.some((other) => other.id === id))
    .map(eventLabel);

/** What an edit changed in a contact: which fields (never what they say) and
 *  which tags. Nothing for an edit that left it as it was. */
export function contactChangeFacts(
  before: Contact,
  after: Contact,
): AccountEventFact[] {
  const was = before.toJSON();
  const is = after.toJSON();
  const fields = [
    ...(was.name !== is.name ? (["name"] as const) : []),
    ...(was.email !== is.email ? (["email"] as const) : []),
    ...(was.phone?.e164 !== is.phone?.e164 ? (["phone"] as const) : []),
    ...(was.avatarRef !== is.avatarRef ? (["avatar"] as const) : []),
  ];
  const added = missingIn(is.tags, was.tags);
  const removed = missingIn(was.tags, is.tags);
  return [
    ...(fields.length > 0
      ? [{ type: "contact.updated" as const, payload: { fields } }]
      : []),
    ...(added.length > 0
      ? [{ type: "contact.tagged" as const, payload: { tags: added } }]
      : []),
    ...(removed.length > 0
      ? [{ type: "contact.untagged" as const, payload: { tags: removed } }]
      : []),
  ];
}
