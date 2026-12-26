package db

import (
	"testing"
	"time"
)

// What the connector writes of a chat reaches the account's log by a trigger
// on `device_event`: each fact once, and none of what WhatsApp repeats. The
// API's writers are in message-account-events.db.spec.ts.
func TestTheAccountHearsOfAChat(t *testing.T) {
	d, deviceID := testDB(t)
	ctx := t.Context()
	must := func(err error) {
		t.Helper()
		if err != nil {
			t.Fatal(err)
		}
	}
	told := func(want string) {
		t.Helper()
		got := one[string](t, d, `
			SELECT coalesce(string_agg(replace(type, 'chat.', '') || ':' || (payload->>'by'), ' ' ORDER BY ordinal), '')
			FROM account_event WHERE payload->>'deviceId' = $1 AND type LIKE 'chat.message%'`, deviceID)
		if got != want {
			t.Errorf("the account heard %q, want %q", got, want)
		}
		exec(t, d, `DELETE FROM account_event WHERE payload->>'deviceId' = $1`, deviceID)
	}

	m := inbound("IN", "1@lid", "")
	must(d.SaveMessage(ctx, deviceID, m))
	must(d.SaveMessage(ctx, deviceID, m)) // redelivered
	told("message_received:contact")

	id := enqueue(t, d, deviceID, "1@lid", false, 0)
	told("")
	if _, err := d.ClaimNext(ctx, deviceID, "OUT"); err != nil {
		t.Fatal(err)
	}
	ours := Message{
		Chat: Chat{JID: "1@lid"}, WaID: "OUT", FromMe: true, Type: "text",
		Content: `{"text":"oi"}`, Raw: `{"conversation":"oi"}`, SentAt: time.Now(),
	}
	must(d.CompleteSend(ctx, deviceID, id, ours))
	must(d.CompleteSend(ctx, deviceID, id, ours))
	for _, receipt := range []string{OutboxDelivered, OutboxDelivered, OutboxRead} {
		must(d.ApplyReceipt(ctx, deviceID, []string{"OUT"}, receipt, time.Now()))
	}
	told("message_sent:api message_delivered:api message_read:api")

	must(d.SaveReaction(ctx, deviceID, reaction("R", "1@lid", "", "OUT", "1@lid", "👍", time.Now())))
	must(d.ApplyChange(ctx, deviceID, MessageChange{
		ChatJID: "1@lid", WaID: "OUT", Outbound: true, Kind: ChangeDeleted, At: time.Now(),
	}))
	told("message_reacted:contact message_deleted:device")

	late := enqueue(t, d, deviceID, "1@lid", false, 2*time.Hour)
	exec(t, d, `UPDATE message SET expires_at = now() - interval '1 minute' WHERE id = $1`, late)
	must(d.ExpireStale(ctx))
	told("message_failed:api")
}
