package db

import (
	"context"
	"testing"
	"time"
)

// The user deleted a contact, then holds the person again: imported with the
// same phone (the import gives the phone to the new contact). What the person
// sends is no longer dropped: it goes to the new contact, which takes the
// deleted one's identities (a HANDOVER), by the phone JID and by the LID.
func TestAPersonHeldAgainByALiveContactIsHeardAgain(t *testing.T) {
	d, deviceID := testDB(t)
	ctx := t.Context()
	const phone = "5511988887777"
	if err := d.SaveMessage(ctx, deviceID, inbound("WA1", "a@lid", phone)); err != nil {
		t.Fatal(err)
	}
	oldChat := one[string](t, d, `SELECT id FROM chat WHERE device_id = $1`, deviceID)
	oldContact := one[string](t, d, `SELECT contact_id FROM chat WHERE id = $1`, oldChat)
	exec(t, d, `UPDATE chat SET deleted_at = now() WHERE id = $1`, oldChat)
	exec(t, d, `UPDATE contact SET deleted_at = now() WHERE id = $1`, oldContact)
	// The import: a new contact takes the phone of the deleted one.
	imported := one[string](t, d, `
		WITH freed AS (
			UPDATE contact SET phone_id = NULL WHERE id = $1 RETURNING account_id
		), p AS (
			INSERT INTO phone (account_id, country_code, national_number, e164, owner_type)
			SELECT account_id, '55', '11988887777', '+5511988887777', 'CONTACT' FROM freed
			ON CONFLICT (account_id, owner_type, e164) DO UPDATE SET updated_at = now()
			RETURNING id, account_id
		)
		INSERT INTO contact (account_id, name, name_source, source, phone_id)
		SELECT account_id, 'Ana importada', 'USER', 'MANUAL', id FROM p
		RETURNING id`, oldContact)

	if err := d.SaveMessage(ctx, deviceID, inbound("WA2", phone+"@s.whatsapp.net", phone)); err != nil {
		t.Fatal(err)
	}
	if err := d.SaveMessage(ctx, deviceID, inbound("WA3", "a@lid", "")); err != nil {
		t.Fatal(err)
	}

	live := one[string](t, d, `SELECT id FROM chat WHERE device_id = $1 AND deleted_at IS NULL`, deviceID)
	if got := one[string](t, d, `SELECT contact_id FROM chat WHERE id = $1`, live); got != imported {
		t.Fatalf("the live chat is of %s, want the imported contact", got)
	}
	if n := one[int](t, d, `SELECT count(*)::int FROM message WHERE chat_id = $1`, live); n != 2 {
		t.Errorf("the live chat has %d messages, want both answers", n)
	}
	if n := one[int](t, d, `SELECT count(*)::int FROM message WHERE chat_id = $1`, oldChat); n != 1 {
		t.Errorf("the deleted chat has %d messages, want its own one", n)
	}
	if n := one[int](t, d, `
		SELECT count(*)::int FROM contact_merge
		WHERE kind = 'HANDOVER' AND from_contact_id = $1 AND into_contact_id = $2`, oldContact, imported); n == 0 {
		t.Error("the handover was not recorded")
	}
	if n := one[int](t, d, `SELECT count(*)::int FROM messaging_identity WHERE contact_id = $1`, oldContact); n != 0 {
		t.Errorf("the deleted contact kept %d identities", n)
	}
	if !one[bool](t, d, `SELECT deleted_at IS NOT NULL FROM contact WHERE id = $1`, oldContact) {
		t.Error("the deleted contact is live again")
	}
}

// The deleted chat is the LID one, and it knows the phone. The user starts the
// conversation by the phone JID (release_deleted_chats, then the API's chat,
// linked): the answer that comes under the LID lands in the live chat, whether
// only the chat or the contact too was deleted.
func TestAStartByPhoneFreesTheDeletedLIDChat(t *testing.T) {
	for _, contactDeleted := range []bool{false, true} {
		name := "chat deleted"
		if contactDeleted {
			name = "contact deleted"
		}
		t.Run(name, func(t *testing.T) {
			d, deviceID := testDB(t)
			ctx := t.Context()
			const phone = "5511988886666"
			if err := d.SaveMessage(ctx, deviceID, inbound("WA1", "b@lid", phone)); err != nil {
				t.Fatal(err)
			}
			oldChat := one[string](t, d, `SELECT id FROM chat WHERE device_id = $1`, deviceID)
			exec(t, d, `UPDATE chat SET deleted_at = now() WHERE id = $1`, oldChat)
			if contactDeleted {
				exec(t, d, `UPDATE contact SET deleted_at = now()
					WHERE id = (SELECT contact_id FROM chat WHERE id = $1)`, oldChat)
			}

			// The start, as the API's openWhatsAppChat does it.
			exec(t, d, `SELECT release_deleted_chats($1, $2, $3, NULL, NULL, NULL)`,
				deviceID, phone+"@s.whatsapp.net", phone)
			enqueue(t, d, deviceID, phone+"@s.whatsapp.net", true, 0)
			exec(t, d, `SELECT link_chat_contact(id) FROM chat WHERE device_id = $1 AND jid = $2`,
				deviceID, phone+"@s.whatsapp.net")

			if err := d.SaveMessage(ctx, deviceID, inbound("WA2", "b@lid", "")); err != nil {
				t.Fatal(err)
			}
			if n := one[int](t, d, `SELECT count(*)::int FROM chat WHERE device_id = $1 AND deleted_at IS NULL`, deviceID); n != 1 {
				t.Fatalf("%d live chats, want the started one", n)
			}
			if !one[bool](t, d, `
				SELECT c.deleted_at IS NULL FROM message m JOIN chat c ON c.id = m.chat_id
				WHERE m.device_id = $1 AND m.wa_message_id = 'WA2'`, deviceID) {
				t.Error("the answer is not in the live chat")
			}
			if n := one[int](t, d, `SELECT count(*)::int FROM message WHERE chat_id = $1`, oldChat); n != 1 {
				t.Errorf("the deleted chat has %d messages, want its own one", n)
			}
		})
	}
}

// A delete that commits between the drop check and the insert: the message
// waits for it, then is refused by the database (message_live_chat), and
// SaveMessage takes that as a drop. Nothing of it is kept.
func TestADeleteThatWinsTheRaceDropsTheMessage(t *testing.T) {
	d, deviceID := testDB(t)
	ctx := t.Context()
	if err := d.SaveMessage(ctx, deviceID, inbound("WA1", "c@lid", "5511")); err != nil {
		t.Fatal(err)
	}
	chatID := one[string](t, d, `SELECT id FROM chat WHERE device_id = $1`, deviceID)
	events := one[int](t, d, `SELECT count(*)::int FROM device_event WHERE device_id = $1`, deviceID)

	deleting, err := d.pool.Begin(ctx)
	if err != nil {
		t.Fatal(err)
	}
	defer func() { _ = deleting.Rollback(context.Background()) }()
	if _, err := deleting.Exec(ctx, `UPDATE chat SET deleted_at = now() WHERE id = $1`, chatID); err != nil {
		t.Fatal(err)
	}

	done := make(chan error, 1)
	go func() { done <- d.SaveMessage(ctx, deviceID, inbound("WA2", "c@lid", "5511")) }()
	select {
	case err := <-done:
		t.Fatalf("the message did not wait for the delete in flight (err %v)", err)
	case <-time.After(300 * time.Millisecond):
	}
	if err := deleting.Commit(ctx); err != nil {
		t.Fatal(err)
	}
	if err := <-done; err != nil {
		t.Fatalf("a refused message is a drop, not an error: %v", err)
	}
	if n := one[int](t, d, `SELECT count(*)::int FROM message WHERE device_id = $1`, deviceID); n != 1 {
		t.Errorf("%d messages: the one for the deleted chat was stored", n)
	}
	if n := one[int](t, d, `SELECT count(*)::int FROM device_event WHERE device_id = $1`, deviceID); n != events {
		t.Errorf("%d events for what was dropped", n-events)
	}
}
