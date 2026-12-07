import { personOf, type ChatPersonRow } from "./chat-person";

type Identity = NonNullable<ChatPersonRow["contact"]>["identities"][number];

const NOW = new Date("2026-12-05T12:00:00.000Z");

const row = (overrides: Partial<ChatPersonRow> = {}): ChatPersonRow => ({
  type: "WHATSAPP",
  device_id: "device-1",
  is_group: false,
  name: "the chat's own name",
  avatar_key: "avatars/chat",
  avatar_checked_at: NOW,
  contact: null,
  device: { official: null },
  ...overrides,
});

const contact = (
  identities: Identity[],
  overrides: Partial<NonNullable<ChatPersonRow["contact"]>> = {},
): NonNullable<ChatPersonRow["contact"]> => ({
  id: "contact-1",
  name: "Ana",
  avatar_key: "avatars/ana",
  avatar_checked_at: NOW,
  avatar_ref: "avatar-07",
  identities,
  ...overrides,
});

const identity = (
  channel: Identity["channel"],
  identifier_type: Identity["identifier_type"],
  external_id: string,
  scope = "",
): Identity => ({ channel, identifier_type, scope, external_id });

describe("personOf", () => {
  it("reads a group from its chat: its name and photo, and nobody's ids", () => {
    expect(personOf(row({ is_group: true }))).toEqual({
      contactId: null,
      name: "the chat's own name",
      phone: null,
      username: null,
      igsid: null,
      bsuid: null,
      avatarKey: "avatars/chat",
      avatarCheckedAt: NOW,
      avatarRef: null,
    });
  });

  it("knows nothing of a person chat with no contact yet, not even the chat's columns", () => {
    expect(personOf(row())).toEqual({
      contactId: null,
      name: null,
      phone: null,
      username: null,
      igsid: null,
      bsuid: null,
      avatarKey: null,
      avatarCheckedAt: null,
      avatarRef: null,
    });
  });

  it("reads a person from the contact: the newest phone of the chat's channel", () => {
    const person = personOf(
      row({
        contact: contact([
          // The newest first, as CHAT_PERSON orders them.
          identity("WHATSAPP_CLOUD", "PHONE", "5511900000001"),
          identity("WHATSAPP_WEB", "PHONE", "5511900000002"),
          identity("WHATSAPP_WEB", "PHONE", "5511900000003"),
        ]),
      }),
    );
    expect(person).toMatchObject({
      contactId: "contact-1",
      name: "Ana",
      phone: "5511900000002",
      avatarKey: "avatars/ana",
      avatarRef: "avatar-07",
    });
  });

  it("gives no name for a contact the channel gave nothing to call by", () => {
    expect(personOf(row({ contact: contact([], { name: "" }) })).name).toBe(
      null,
    );
  });

  it("reads an IGSID only of the chat's device: it is scoped", () => {
    const igsids = [
      identity("INSTAGRAM", "IGSID", "of-another-device", "device-2"),
      identity("INSTAGRAM", "IGSID", "of-this-device", "device-1"),
      identity("INSTAGRAM", "IG_USERNAME", "ana"),
    ];
    expect(
      personOf(row({ type: "INSTAGRAM", contact: contact(igsids) })),
    ).toMatchObject({ igsid: "of-this-device", username: "ana", phone: null });
    expect(
      personOf(row({ type: "INSTAGRAM", contact: contact(igsids.slice(0, 1)) }))
        .igsid,
    ).toBeNull();
  });

  it("reads a BSUID only of the device's official account: it is scoped", () => {
    const bsuids = [
      identity("WHATSAPP_CLOUD", "BSUID", "BR.other", "waba-2"),
      identity("WHATSAPP_CLOUD", "BSUID", "BR.mine", "waba-1"),
      identity("WHATSAPP_CLOUD", "PHONE", "5511900000004"),
    ];
    const official = (officialAccountId: string | null) =>
      row({
        type: "WHATSAPP_OFFICIAL",
        contact: contact(bsuids),
        device: {
          official:
            officialAccountId === null
              ? null
              : { official_account_id: officialAccountId },
        },
      });
    expect(personOf(official("waba-1"))).toMatchObject({
      bsuid: "BR.mine",
      phone: "5511900000004",
    });
    expect(personOf(official("waba-3")).bsuid).toBeNull();
    // A device with no official account has no BSUID to read.
    expect(personOf(official(null)).bsuid).toBeNull();
  });
});
