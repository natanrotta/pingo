package db

import (
	"context"
	"errors"
	"time"

	"github.com/jackc/pgx/v5"
)

// SyncsHistory reports whether the device was created to import its history
// and that import is still open (`sync_history`): then what the phone sends at
// pairing is stored, not only the chats. The import happens once: it closes at
// 100%, when the user cancels it, or when a "sync now" starts, and what the
// phone sends later (a reconnect) is then not stored.
func (d *DB) SyncsHistory(ctx context.Context, deviceID string) (bool, error) {
	var syncs bool
	err := d.pool.QueryRow(ctx,
		`SELECT sync_history AND EXISTS (
          SELECT 1 FROM device d JOIN account_feature f ON f.account_id = d.account_id
          WHERE d.id = $1 AND f.key = 'WHATSAPP_QR'
        ) FROM device_whatsapp WHERE device_id = $1`, deviceID).Scan(&syncs)
	if errors.Is(err, pgx.ErrNoRows) {
		return false, ErrNotFound
	}
	return syncs, err
}

// SaveHistory stores the messages of one chat from the imported history, in
// one transaction. It is not news: no event (so no webhook), received ones are
// already read (no unread count), and the dashboard hears once about the chat
// instead of once per message (`pingo.history_import`, see `message_live`). A message already stored is left as it is.
// A file among them is copied like any other: the API's media job of the
// device is woken (`device_events`, with no event behind it).
func (d *DB) SaveHistory(ctx context.Context, deviceID string, chat Chat, messages []Message) error {
	if len(messages) == 0 {
		return nil
	}
	if !isConversation(chat.JID) {
		logNotConversation(deviceID, "")
		return nil
	}
	return refusedDrop(deviceID, "", ignoreGone(d.inInboundTx(ctx, deviceID, func(tx pgx.Tx) error {
		if _, err := tx.Exec(ctx, `SELECT set_config('pingo.history_import', 'on', true)`); err != nil {
			return err
		}
		var newest time.Time
		for _, m := range messages {
			if m.SentAt.After(newest) {
				newest = m.SentAt
			}
		}
		// The history of a deleted chat or contact is dropped with the rest.
		dropped, err := inboundDropped(ctx, tx, deviceID, chat)
		if err != nil {
			return err
		}
		if dropped {
			logDropped(deviceID, "")
			return nil
		}
		// fromMe: the chat's last inbound time is the seed's business.
		stored, err := upsertChatRow(ctx, tx, deviceID, chat, newest, true)
		if err != nil {
			return err
		}
		if !chat.IsGroup {
			if stored, err = linkChatContact(ctx, tx, stored, chat); err != nil {
				return err
			}
		}
		files := false
		for i := range messages {
			messages[i].Historic = true
			inserted, err := insertMessage(ctx, tx, deviceID, stored, &messages[i])
			if err != nil {
				return err
			}
			if !inserted {
				continue
			}
			files = files || messages[i].HasMedia
			// It counts for who waits and who answered.
			if err := trackChat(ctx, tx, stored.ID, messages[i]); err != nil {
				return err
			}
		}
		if files {
			if _, err := tx.Exec(ctx, `SELECT pg_notify('device_events', $1)`, deviceID); err != nil {
				return err
			}
		}
		_, err = tx.Exec(ctx, `SELECT live_event($1, 'chat.updated', $2, $3, NULL)`,
			stored.AccountID, deviceID, stored.ID)
		return err
	})))
}

// HistoryProgress records where the import asked for at pairing is: the
// percent the phone reports, in `history_progress`. 100 closes it
// (`sync_history` off). Only while the import is open: one that ended, was
// canceled or gave way to a "sync now" is not touched. Each report goes to the
// dashboard's live stream as `history_sync.progress`, whose id is the device's.
func (d *DB) HistoryProgress(ctx context.Context, deviceID string, percent uint32) error {
	if percent > 100 {
		percent = 100
	}
	return ignoreGone(d.inInboundTx(ctx, deviceID, func(tx pgx.Tx) error {
		_, err := tx.Exec(ctx, `
			WITH moved AS (
				UPDATE device_whatsapp SET
					history_progress = GREATEST(COALESCE(history_progress, 0), $2),
					history_progress_at = now(),
					sync_history = GREATEST(COALESCE(history_progress, 0), $2) < 100,
					updated_at = now()
				WHERE device_id = $1 AND sync_history
				RETURNING device_id, history_progress)
			SELECT pg_notify('live_events', json_build_object(
				'a', d.account_id, 't', 'history_sync.progress', 'd', d.id,
				's', json_build_object(
					'id', d.id,
					'status', CASE WHEN m.history_progress >= 100 THEN 'DONE' ELSE 'RUNNING' END,
					'done', m.history_progress, 'total', 100))::text)
			FROM moved m JOIN device d ON d.id = m.device_id`, deviceID, int32(percent))
		return err
	}))
}

// Oldest is the oldest stored message of a chat: a request for older history
// starts from it.
type Oldest struct {
	ChatJID string
	WaID    string
	FromMe  bool
	At      time.Time
}

// OldestMessage returns ErrNotFound when the chat has no message from WhatsApp.
func (d *DB) OldestMessage(ctx context.Context, deviceID, chatJID string) (Oldest, error) {
	oldest := Oldest{ChatJID: chatJID}
	err := d.pool.QueryRow(ctx, `
		SELECT m.wa_message_id, m.type = 'OUTBOUND', m.occurred_at
		FROM chat c JOIN message m ON m.chat_id = c.id
		WHERE c.device_id = $1 AND c.jid = $2 AND m.wa_message_id IS NOT NULL
		ORDER BY m.occurred_at, m.id
		LIMIT 1`, deviceID, chatJID).Scan(&oldest.WaID, &oldest.FromMe, &oldest.At)
	if errors.Is(err, pgx.ErrNoRows) {
		return oldest, ErrNotFound
	}
	return oldest, err
}
