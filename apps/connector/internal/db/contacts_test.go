package db

import (
	"fmt"
	"testing"
	"time"

	"github.com/google/uuid"
)

// secondDevice is another number of the account of deviceID.
func secondDevice(t *testing.T, d *DB, deviceID string) string {
	t.Helper()
	id := uuid.NewString()
	exec(t, d, `
		INSERT INTO device (id, account_id, name, signing_secret, updated_at)
		SELECT $1, account_id, 'second', 's', now() FROM device WHERE id = $2`, id, deviceID)
	exec(t, d, `INSERT INTO device_whatsapp (device_id) VALUES ($1)`, id)
	return id
}

func contactsOf(t *testing.T, d *DB, deviceID string) int {
	t.Helper()
	return one[int](t, d, `
		SELECT count(*)::int FROM contact
		WHERE account_id = (SELECT account_id FROM device WHERE id = $1) AND deleted_at IS NULL`, deviceID)
}

func TestAReceivedMessageGivesItsChatAContact(t *testing.T) {
	d, deviceID := testDB(t)
	if err := d.SaveMessage(t.Context(), deviceID, inbound("A1", "111@lid", "5511988887777")); err != nil {
		t.Fatal(err)
	}
	contactID := one[string](t, d, `SELECT contact_id FROM chat WHERE device_id = $1 AND jid = '111@lid'`, deviceID)
	if name := one[string](t, d, `SELECT name FROM contact WHERE id = $1`, contactID); name != "Ana" {
		t.Errorf("the contact is named %q, not by the push name", name)
	}
	identities := one[string](t, d, `
		SELECT string_agg(identifier_type || ':' || external_id, ',' ORDER BY identifier_type)
		FROM messaging_identity WHERE contact_id = $1 AND channel = 'WHATSAPP_WEB'`, contactID)
	if identities != "LID:111,PHONE:5511988887777" {
		t.Errorf("identities: %s", identities)
	}
}

func TestTheSamePersonOnTwoNumbersIsOneContact(t *testing.T) {
	d, deviceID := testDB(t)
	other := secondDevice(t, d, deviceID)
	if err := d.SaveMessage(t.Context(), deviceID, inbound("A1", "111@lid", "5511988887777")); err != nil {
		t.Fatal(err)
	}
	// The other number only knows the phone.
	if err := d.SaveMessage(t.Context(), other, inbound("B1", "5511988887777@s.whatsapp.net", "5511988887777")); err != nil {
		t.Fatal(err)
	}
	if n := contactsOf(t, d, deviceID); n != 1 {
		t.Fatalf("%d contacts for one person", n)
	}
	if n := one[int](t, d, `SELECT count(DISTINCT contact_id)::int FROM chat WHERE device_id IN ($1, $2)`, deviceID, other); n != 1 {
		t.Errorf("the two chats point to %d contacts", n)
	}
}

func TestALIDRevealedAfterThePhoneKeepsTheContact(t *testing.T) {
	d, deviceID := testDB(t)
	phoneJID := "5511988887777@s.whatsapp.net"
	if err := d.SaveMessage(t.Context(), deviceID, inbound("A1", phoneJID, "5511988887777")); err != nil {
		t.Fatal(err)
	}
	before := one[string](t, d, `SELECT contact_id FROM chat WHERE device_id = $1`, deviceID)
	if err := d.SaveMessage(t.Context(), deviceID, inbound("A2", "111@lid", "5511988887777")); err != nil {
		t.Fatal(err)
	}
	if after := one[string](t, d, `SELECT contact_id FROM chat WHERE device_id = $1 AND jid = '111@lid'`, deviceID); after != before {
		t.Error("the LID made a new contact")
	}
	if n := contactsOf(t, d, deviceID); n != 1 {
		t.Errorf("%d contacts", n)
	}
}

func TestTwoChatsOfADeviceJoinWhenAnotherNumberLinksTheirContacts(t *testing.T) {
	d, deviceID := testDB(t)
	other := secondDevice(t, d, deviceID)
	// This number knows the person twice: by phone, and by a LID with no phone.
	if err := d.SaveMessage(t.Context(), deviceID, inbound("A1", "5511988887777@s.whatsapp.net", "5511988887777")); err != nil {
		t.Fatal(err)
	}
	if err := d.SaveMessage(t.Context(), deviceID, inbound("A2", "111@lid", "")); err != nil {
		t.Fatal(err)
	}
	if n := contactsOf(t, d, deviceID); n != 2 {
		t.Fatalf("%d contacts before WhatsApp linked them", n)
	}
	// The other number learns that the LID has that phone.
	if err := d.SaveMessage(t.Context(), other, inbound("B1", "111@lid", "5511988887777")); err != nil {
		t.Fatal(err)
	}
	if n := contactsOf(t, d, deviceID); n != 1 {
		t.Errorf("%d contacts", n)
	}
	if jids := one[string](t, d, `SELECT string_agg(jid, ',') FROM chat WHERE device_id = $1`, deviceID); jids != "111@lid" {
		t.Errorf("the chats of this number: %s", jids)
	}
	if n := one[int](t, d, `SELECT count(*)::int FROM message WHERE device_id = $1`, deviceID); n != 2 {
		t.Errorf("%d messages kept", n)
	}
}

func TestAGroupHasNoContact(t *testing.T) {
	d, deviceID := testDB(t)
	m := inbound("G1", "1203@g.us", "")
	m.Chat.IsGroup, m.Chat.Name = true, ""
	if err := d.SaveMessage(t.Context(), deviceID, m); err != nil {
		t.Fatal(err)
	}
	if one[bool](t, d, `SELECT contact_id IS NOT NULL FROM chat WHERE device_id = $1`, deviceID) {
		t.Error("a group got a contact")
	}
	if n := contactsOf(t, d, deviceID); n != 0 {
		t.Errorf("%d contacts", n)
	}
}

// A message by the phone JID of a person whose chat on this number is under
// the LID goes to that chat: it stays, as the one with WhatsApp's own key, and
// the message is stored and announced there.
func TestAMessageByThePhoneGoesToThePersonsLIDChat(t *testing.T) {
	d, deviceID := testDB(t)
	if err := d.SaveMessage(t.Context(), deviceID, inbound("A1", "111@lid", "5511988887777")); err != nil {
		t.Fatal(err)
	}
	lidChat := one[string](t, d, `SELECT id FROM chat WHERE device_id = $1`, deviceID)
	if err := d.SaveMessage(t.Context(), deviceID, inbound("A2", "5511988887777@s.whatsapp.net", "5511988887777")); err != nil {
		t.Fatal(err)
	}
	if chats := one[string](t, d, `SELECT string_agg(id || ' ' || jid, ',') FROM chat WHERE device_id = $1`, deviceID); chats != lidChat+" 111@lid" {
		t.Errorf("the chats of this number: %s", chats)
	}
	if n := one[int](t, d, `SELECT count(*)::int FROM message WHERE chat_id = $1`, lidChat); n != 2 {
		t.Errorf("%d messages in the LID's chat", n)
	}
	if jid := one[string](t, d, `
		SELECT payload->>'chatJid' FROM device_event
		WHERE device_id = $1 AND payload->>'messageId' IS NOT NULL
		ORDER BY seq DESC LIMIT 1`, deviceID); jid != "111@lid" {
		t.Errorf("the event names the chat %s", jid)
	}
}

// The seed links its chats after it, each in its own transaction, so a phone
// with thousands of chats holds no lock for long.
func TestASeedLinksThousandsOfChats(t *testing.T) {
	d, deviceID := testDB(t)
	chats := make([]KnownChat, 2000)
	for i := range chats {
		chats[i] = KnownChat{
			Chat:          Chat{JID: fmt.Sprintf("%d@lid", 1000+i), Phone: fmt.Sprintf("55119%08d", i)},
			LastMessageAt: time.Now(),
		}
	}
	chats = append(chats, KnownChat{Chat: Chat{JID: "1203@g.us", IsGroup: true}, LastMessageAt: time.Now()})
	if err := d.SeedChats(t.Context(), deviceID, chats); err != nil {
		t.Fatal(err)
	}
	if n := one[int](t, d, `SELECT count(*)::int FROM chat WHERE device_id = $1 AND contact_id IS NULL AND NOT is_group`, deviceID); n != 0 {
		t.Errorf("%d seeded chats with no contact", n)
	}
	if n := contactsOf(t, d, deviceID); n != 2000 {
		t.Errorf("%d contacts", n)
	}
	if n := one[int](t, d, `SELECT count(*)::int FROM chat WHERE device_id = $1 AND is_group AND contact_id IS NOT NULL`, deviceID); n != 0 {
		t.Error("the group got a contact")
	}
}

// Deleting is final (contacts, Etapa 4b): neither a message, the seed nor the
// history brings back a contact the user deleted, on any number.
func TestNothingBringsBackADeletedContact(t *testing.T) {
	d, deviceID := testDB(t)
	other := secondDevice(t, d, deviceID)
	if err := d.SaveMessage(t.Context(), deviceID, inbound("A1", "111@lid", "5511988887777")); err != nil {
		t.Fatal(err)
	}
	contactID := one[string](t, d, `SELECT contact_id FROM chat WHERE device_id = $1`, deviceID)
	exec(t, d, `UPDATE contact SET deleted_at = now() WHERE id = $1`, contactID)

	if err := d.SeedChats(t.Context(), other, []KnownChat{
		{Chat: Chat{JID: "111@lid", Phone: "5511988887777"}, LastMessageAt: time.Now()},
	}); err != nil {
		t.Fatal(err)
	}
	old := inbound("H1", "111@lid", "5511988887777")
	if err := d.SaveHistory(t.Context(), other, old.Chat, []Message{old}); err != nil {
		t.Fatal(err)
	}
	// By the LID, and by the phone alone.
	for _, m := range []Message{
		inbound("B1", "111@lid", "5511988887777"),
		inbound("B2", "5511988887777@s.whatsapp.net", "5511988887777"),
	} {
		for _, device := range []string{deviceID, other} {
			if err := d.SaveMessage(t.Context(), device, m); err != nil {
				t.Fatal(err)
			}
		}
	}
	if n := contactsOf(t, d, deviceID); n != 0 {
		t.Errorf("the contact came back, or another took its place (%d live)", n)
	}
	if n := one[int](t, d, `SELECT count(*)::int FROM chat WHERE device_id = $1`, other); n != 0 {
		t.Errorf("%d chats of the deleted contact on the other number", n)
	}
	if n := one[int](t, d, `SELECT count(*)::int FROM message WHERE device_id IN ($1, $2)`, deviceID, other); n != 1 {
		t.Errorf("%d messages, want only the first", n)
	}
}
