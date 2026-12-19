package db

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"math"
	"slices"
	"strings"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
)

// Chat identifies a conversation by its canonical JID.
type Chat struct {
	JID     string
	Phone   string
	Name    string
	IsGroup bool
}

// Message is a message of either direction. Raw is what wa.EncodeRaw returns.
type Message struct {
	ID         string
	Chat       Chat
	WaID       string
	SenderJID  string
	SenderName string
	FromMe     bool
	Type       string
	HasMedia   bool
	MediaMime  string
	MediaSize  uint64
	// ReplyToWaID is WhatsApp's id of what it answers.
	ReplyToWaID string
	IsForwarded bool
	Content     string
	Raw         string
	SentAt      time.Time
	// Historic is a message from the imported history: one received is stored
	// as read (it was, on the phone), and one of ours with HistoryStatus.
	Historic bool
	// HistoryStatus is how far one of ours got, as the phone reported it
	// (SERVER_ACK, DELIVERY_ACK, READ or PLAYED); "" when it did not say.
	HistoryStatus string
}

// storedChat is the row of a chat, locked until the end of the transaction.
// JID is its key now: a chat that another one of the person joined may have
// the other's (the LID).
type storedChat struct{ ID, AccountID, JID string }

type messageReceived struct {
	MessageID   string `json:"messageId"`
	ChatID      string `json:"chatId"`
	ChatJID     string `json:"chatJid"`
	MessageType string `json:"messageType"`
}

type messageSent struct {
	messageReceived
	// Origin is "pingo", or "phone" for what the owner typed on another device.
	Origin   string `json:"origin"`
	OutboxID string `json:"outboxId,omitempty"`
}

// SaveMessage stores a message that came from WhatsApp, with its event, in one
// transaction. WhatsApp gets its ack only after this succeeds, so a redelivery
// is expected: it must neither fail nor produce a second event.
//
// What the person sends to a deleted chat or contact is dropped, before
// anything of it is stored (inboundDropped), and so is what the owner typed on
// the phone into such a chat: deleting is final. A send of Pingo's that was
// queued before the chat was deleted is still completed by CompleteSend.
func (d *DB) SaveMessage(ctx context.Context, deviceID string, m Message) error {
	if !isConversation(m.Chat.JID) {
		logNotConversation(deviceID, m.WaID)
		return nil
	}
	return refusedDrop(deviceID, m.WaID, ignoreGone(d.inInboundTx(ctx, deviceID, func(tx pgx.Tx) error {
		dropped, err := inboundDropped(ctx, tx, deviceID, m.Chat)
		if err != nil {
			return err
		}
		if dropped {
			logDropped(deviceID, m.WaID)
			return nil
		}
		chat, err := upsertChat(ctx, tx, deviceID, m.Chat, m.SentAt, m.FromMe)
		if err != nil {
			return err
		}
		if m.FromMe {
			// The echo of one of our sends: the row is there since the API
			// accepted it, and has this id since the claim. It can come
			// before CompleteSend, and then it is what completes the send.
			filled, err := fillOwn(ctx, tx, deviceID, chat, "", &m)
			if err != nil {
				return err
			}
			if filled {
				return ownSent(ctx, tx, deviceID, chat, m)
			}
			// Already stored, in whatever chat: a send that was completed, or
			// a redelivery of what was typed on the phone.
			stored, err := ownExists(ctx, tx, deviceID, m.WaID)
			if err != nil || stored {
				return err
			}
		}
		inserted, err := insertMessage(ctx, tx, deviceID, chat, &m)
		if err != nil || !inserted {
			return err
		}
		if err := trackChat(ctx, tx, chat.ID, m); err != nil {
			return err
		}
		event := messageReceived{MessageID: m.ID, ChatID: chat.ID, ChatJID: chat.JID, MessageType: m.Type}
		if m.FromMe {
			return appendEvent(ctx, tx, deviceID, EventMessageSent,
				messageSent{messageReceived: event, Origin: "phone"})
		}
		return appendEvent(ctx, tx, deviceID, EventMessageReceived, event)
	})))
}

// inboundDropped reports whether what comes from WhatsApp for this chat is for
// a chat, or a contact, that the user deleted (the database's
// inbound_dropped, which the API's writers run too). A group is dropped only
// when its chat was deleted.
func inboundDropped(ctx context.Context, tx pgx.Tx, deviceID string, chat Chat) (bool, error) {
	// It may free the person's deleted chats: their keys come first.
	if err := lockPerson(ctx, tx, deviceID, chat); err != nil {
		return false, err
	}
	// As link_whatsapp_chat reads the chat: the user of a LID or phone JID.
	user, server, _ := strings.Cut(chat.JID, "@")
	var lid string
	phone := chat.Phone
	switch server {
	case "lid":
		lid = user
	case "s.whatsapp.net":
		if phone == "" {
			phone = user
		}
	}
	var dropped bool
	err := tx.QueryRow(ctx, `SELECT inbound_dropped($1, $2, $3, $4, NULL, NULL, NULL)`,
		deviceID, chat.JID, nullable(lid), nullable(phone)).Scan(&dropped)
	return dropped, err
}

// refusedDrop takes the database's refusal of a message for a deleted chat
// (the trigger message_live_chat, SQLSTATE PD001: a delete committed between
// inboundDropped and the insert) as a drop. The transaction was rolled back,
// so nothing of the message is kept, and WhatsApp gets its ack.
func refusedDrop(deviceID, waID string, err error) error {
	var pgErr *pgconn.PgError
	if errors.As(err, &pgErr) && pgErr.Code == "PD001" {
		logDropped(deviceID, waID)
		return nil
	}
	return err
}

// lockPerson takes the identity keys of a person chat's person
// (lock_whatsapp_person: those link_whatsapp_chat takes) before the writer
// locks any chat or contact row, in the one order every writer of a person
// takes them: a WhatsApp message and an official one of the same person wait
// for each other instead of deadlocking. Taking them again is free. Nothing
// for a group.
func lockPerson(ctx context.Context, tx pgx.Tx, deviceID string, chat Chat) error {
	if chat.IsGroup {
		return nil
	}
	_, err := tx.Exec(ctx, `SELECT lock_whatsapp_person($1, $2, $3)`,
		deviceID, chat.JID, nullable(chat.Phone))
	return err
}

// isConversation reports whether a JID is of a chat Pingo keeps: a person (a
// LID or a phone JID) or a group. Status updates, broadcast lists, newsletters
// and bots are not: a person chat needs its contact by the commit
// (chat_person_contact), and those have none. The session filters them first
// (wa.IsConversation); this is the database's own guard.
func isConversation(jid string) bool {
	_, server, _ := strings.Cut(jid, "@")
	switch server {
	case "lid", "s.whatsapp.net", "g.us":
		return true
	}
	return false
}

// logNotConversation notes what was dropped because its JID is of no
// conversation (isConversation), by ids only.
func logNotConversation(deviceID, waID string) {
	slog.Debug("dropped what is of no conversation", "deviceId", deviceID, "waMessageId", waID)
}

// logDropped notes a message dropped by inboundDropped, by ids only.
func logDropped(deviceID, waID string) {
	slog.Debug("dropped a message for a deleted chat or contact",
		"deviceId", deviceID, "waMessageId", waID)
}

// ownExists reports whether the device has a message of ours with this
// WhatsApp id. No unique index says so (a row is unique by chat): the writers
// look first.
func ownExists(ctx context.Context, tx pgx.Tx, deviceID, waID string) (bool, error) {
	var exists bool
	err := tx.QueryRow(ctx, `
		SELECT EXISTS (
			SELECT 1 FROM message
			WHERE device_id = $1 AND wa_message_id = $2 AND type = 'OUTBOUND')`,
		deviceID, waID).Scan(&exists)
	return exists, err
}

// insertMessage returns false for a message that is already stored. One of
// ours was typed on the phone, or comes from the history (a send of Pingo's
// has its row since it was accepted: fillOwn): WhatsApp has it, so it is at
// least SERVER_ACK.
//
// The chat is locked by upsertChat, and created_at is the clock at the insert,
// not the start of the transaction (the default): the API's replies compare it
// with when a chat was announced or dismissed, under that same lock, so a
// message stored after that must never be dated before it.
func insertMessage(
	ctx context.Context, tx pgx.Tx, deviceID string, chat storedChat, m *Message,
) (bool, error) {
	m.ID = uuid.NewString()
	tag, err := tx.Exec(ctx, `
		INSERT INTO message (id, account_id, device_id, chat_id, wa_message_id, sender_jid, sender_name,
			type, content_type, has_media, media_mime_type, media_size, media_status, is_forwarded,
			content, raw, occurred_at, created_at,
			reply_to_message_id, source, status, delivered_at, read_at)
		SELECT $1, $2, $3, $4, $5, $6, $7,
			(CASE WHEN $8 THEN 'OUTBOUND' ELSE 'INBOUND' END)::message_direction,
			$9, $10, $11, $12,
			-- The API's media-store job copies the file to the storage.
			CASE WHEN $10 THEN 'PENDING'::media_status END,
			$13, $14, $15, $16::timestamp(3), clock_timestamp(),
			(SELECT id FROM message WHERE chat_id = $4 AND wa_message_id = $17),
			CASE WHEN $8 THEN 'phone'::message_source END,
			CASE
				WHEN $8 AND $19 <> '' THEN $19::text::message_status
				WHEN $8 THEN 'SERVER_ACK'
			END,
			CASE WHEN $8 AND $19 IN ('DELIVERY_ACK', 'READ', 'PLAYED') THEN $16::timestamp(3) END,
			CASE
				WHEN $8 AND $19 IN ('READ', 'PLAYED') THEN $16::timestamp(3)
				-- A received message of the history was read on the phone: it
				-- never counts as unread here.
				WHEN NOT $8 AND $18 THEN $16::timestamp(3)
			END
		ON CONFLICT (chat_id, wa_message_id) DO NOTHING`,
		m.ID, chat.AccountID, deviceID, chat.ID, m.WaID, m.SenderJID, nullable(m.SenderName),
		m.FromMe, m.Type, m.HasMedia, nullable(m.MediaMime), mediaSize(m.MediaSize), m.IsForwarded,
		m.Content, m.Raw, utc(m.SentAt), nullable(m.ReplyToWaID), m.Historic, m.HistoryStatus)
	return err == nil && tag.RowsAffected() == 1, err
}

// trackChat is what a message that was just inserted changes in its chat,
// besides the preview and the unread count (the trigger message_sync_chat).
// The chat is locked by upsertChat.
//
//   - waiting_since is the first message the person sent after our last one
//     (answered_at), null when nobody waits. A message saved late, older than
//     our answer, does not reopen the wait, and an answer saved late can come
//     between two of theirs. A system notice neither waits nor answers.
//
// The API runs the same statement for what it stores (recordChatActivity, in
// core/database/chat-activity.ts): change both together.
func trackChat(ctx context.Context, tx pgx.Tx, chatID string, m Message) error {
	if m.Type == "reaction" {
		return nil
	}
	_, err := tx.Exec(ctx, `
		UPDATE chat SET
			waiting_since = CASE
				WHEN NOT $4 OR answered_at >= $2::timestamp(3) THEN waiting_since
				WHEN $3 THEN LEAST(waiting_since, $2::timestamp(3))
				WHEN waiting_since > $2::timestamp(3) THEN waiting_since
				WHEN waiting_since IS NULL THEN NULL
				ELSE `+firstWaitingAfter("chat.id", "$2::timestamp(3)")+` END,
			answered_at = CASE
				WHEN $4 AND NOT $3 THEN GREATEST(answered_at, $2::timestamp(3))
				ELSE answered_at END
		WHERE id = $1`,
		chatID, utc(m.SentAt), !m.FromMe, m.Type != "system")
	return err
}

// firstWaitingAfter is the SQL of the first message the person sent after
// `after` that waits for an answer, read from the index of the chat (chat_id,
// occurred_at, id). Both arguments are SQL written here, never a value.
func firstWaitingAfter(chatID, after string) string {
	return `(
		SELECT w.occurred_at FROM message w
		WHERE w.chat_id = ` + chatID + ` AND w.occurred_at > ` + after + `
			AND w.type = 'INBOUND'
			AND w.content_type NOT IN ('reaction', 'system')
			AND COALESCE(w.wa_message_id, '') NOT LIKE 'comment:%'
			AND COALESCE(w.wa_message_id, '') NOT LIKE 'mention:%'
		ORDER BY w.occurred_at, w.id
		LIMIT 1)`
}

// mediaSize is null when unknown. The sender declares it, so it can also be a
// number that does not fit the column.
func mediaSize(size uint64) *int32 {
	if size == 0 || size > math.MaxInt32 {
		return nil
	}
	return new(int32(size))
}

// upsertChat writes the chat of a message and links its contact. It returns
// the chat to go on with, which may be another one of the person's
// (linkChatContact), and ErrNotFound when the device does not exist (any
// more). What is for a deleted chat or contact was dropped before
// (inboundDropped), except a send of Pingo's.
func upsertChat(
	ctx context.Context, tx pgx.Tx, deviceID string, chat Chat, at time.Time, fromMe bool,
) (storedChat, error) {
	if err := lockPerson(ctx, tx, deviceID, chat); err != nil {
		return storedChat{}, err
	}
	stored, err := upsertChatRow(ctx, tx, deviceID, chat, at, fromMe)
	if err != nil || chat.IsGroup {
		return stored, err
	}
	return linkChatContact(ctx, tx, stored, chat)
}

// upsertChatRow writes the chat alone, locked: by its JID, which is all a
// person chat keeps (who the person is, phone and name, is the contact's:
// contacts, Etapa 4c). A group keeps its name. A new person chat must be
// linked in the same transaction (linkChatContact): the database refuses one
// without its contact at the commit (chat_person_contact).
func upsertChatRow(
	ctx context.Context, tx pgx.Tx, deviceID string, chat Chat, at time.Time, fromMe bool,
) (storedChat, error) {
	var stored storedChat
	if err := mergePhoneChat(ctx, tx, deviceID, chat); err != nil {
		return stored, err
	}
	var inboundAt *time.Time
	if !fromMe {
		inboundAt = nullableTime(at)
	}
	var groupName *string
	if chat.IsGroup {
		groupName = nullable(chat.Name)
	}
	err := tx.QueryRow(ctx, `
		INSERT INTO chat (account_id, device_id, jid, name, is_group,
			last_message_at, last_inbound_at, updated_at)
		SELECT d.account_id, d.id, $2, $3, $4, $5, $6, now()
		FROM device d JOIN device_whatsapp w ON w.device_id = d.id
		WHERE d.id = $1
		ON CONFLICT (device_id, jid) DO UPDATE SET
			name = COALESCE(EXCLUDED.name, chat.name),
			last_message_at = GREATEST(chat.last_message_at, EXCLUDED.last_message_at),
			last_inbound_at = GREATEST(chat.last_inbound_at, EXCLUDED.last_inbound_at),
			updated_at = now()
		RETURNING id, account_id, jid`,
		deviceID, chat.JID, groupName, chat.IsGroup,
		nullableTime(at), inboundAt).Scan(&stored.ID, &stored.AccountID, &stored.JID)
	if errors.Is(err, pgx.ErrNoRows) {
		err = ErrNotFound
	}
	return stored, err
}

// linkChatContact links a person chat to its contact, from the LID of its JID
// and the phone and name the message gave (link_whatsapp_chat); the API's
// writers call the same function (core/database/chat-contact.ts). When another
// chat of the device turns out to be the same person, the two become one, and
// the one that stays is the one with the LID (kept_chat): it returns that one,
// locked. A deleted chat is left as it is.
func linkChatContact(ctx context.Context, tx pgx.Tx, stored storedChat, chat Chat) (storedChat, error) {
	var keptID *string
	err := tx.QueryRow(ctx, `SELECT linked_chat_id FROM link_whatsapp_chat($1, $2, $3)`,
		stored.ID, nullable(chat.Phone), nullable(chat.Name)).Scan(&keptID)
	if errors.Is(err, pgx.ErrNoRows) {
		return stored, nil
	}
	if err != nil || keptID == nil || *keptID == stored.ID {
		return stored, err
	}
	err = tx.QueryRow(ctx, `SELECT id, account_id, jid FROM chat WHERE id = $1`, *keptID).
		Scan(&stored.ID, &stored.AccountID, &stored.JID)
	return stored, err
}

// mergePhoneChat moves a conversation stored under the phone JID to its LID,
// once WhatsApp reveals it. Otherwise one person would have two chats, and the
// first-contact rule would not see that they had already written. The chat keeps
// its id, unless the LID already has one. A deleted chat is neither merged nor
// renamed: what comes for it is dropped, and only a send of Pingo's gets here.
func mergePhoneChat(ctx context.Context, tx pgx.Tx, deviceID string, chat Chat) error {
	if chat.IsGroup || chat.Phone == "" {
		return nil
	}
	phoneJID := chat.Phone + "@s.whatsapp.net"
	if phoneJID == chat.JID {
		return nil
	}
	// Both are locked, always in the same order, before anything changes: no
	// message can arrive in the chat that leaves.
	rows, err := tx.Query(ctx, `
		SELECT id, jid, deleted_at IS NOT NULL FROM chat
		WHERE device_id = $1 AND jid IN ($2, $3)
		ORDER BY id FOR UPDATE`, deviceID, phoneJID, chat.JID)
	if err != nil {
		return err
	}
	type found struct {
		ID, JID string
		Deleted bool
	}
	chats, err := pgx.CollectRows(rows, pgx.RowToStructByPos[found])
	if err != nil {
		return err
	}
	var phoneID, lidID string
	for _, c := range chats {
		if c.Deleted {
			return nil
		}
		if c.JID == phoneJID {
			phoneID = c.ID
		} else {
			lidID = c.ID
		}
	}
	if phoneID == "" {
		return nil
	}
	if lidID == "" {
		err = renameChat(ctx, tx, phoneID, chat.JID)
	} else {
		err = mergeChats(ctx, tx, phoneID, lidID)
	}
	// The sends that wait are messages of the chat: they went with it.
	return err
}

// renameChat gives a chat its new JID.
func renameChat(ctx context.Context, tx pgx.Tx, chatID, toJID string) error {
	_, err := tx.Exec(ctx, `UPDATE chat SET jid = $2, updated_at = now() WHERE id = $1`,
		chatID, toJID)
	return err
}

// mergeChats needs both chats locked. It is the database's merge_person_chats,
// which the contacts' merges run too: a message that both have is kept once
// (the reactions are messages, and move with the others), the chat that stays
// has the last answer of the two and waits since the first message after it,
// and takes the keys it lacks (the phone).
func mergeChats(ctx context.Context, tx pgx.Tx, fromID, toID string) error {
	_, err := tx.Exec(ctx, `SELECT merge_person_chats($1, $2)`, fromID, toID)
	return err
}

// KnownChat is a conversation that existed before the number was paired.
type KnownChat struct {
	Chat
	LastMessageAt time.Time
	// LastInboundAt is zero when the person never wrote.
	LastInboundAt time.Time
}

// SeedChats records who already talks to this number, from the history the
// phone sends at pairing. Without it every old contact would count as a first
// contact. Message content is not kept.
//
// Each person chat is written and linked to its contact in a transaction of
// its own, as a message would write it (upsertChat): a person chat has its
// contact at the commit, and thousands of them in one transaction would hold
// the locks of as many contacts. Groups have no contact, and are written
// together first: the ones that exist are locked in the order of their ids,
// as whoever else locks several chats does (the API's replies,
// mergePhoneChat); the new ones in the order of their JID, which nobody else
// can lock before their insert commits. A chat the API creates between the
// two steps is the gap that is left; inTx retries the deadlock. A chat the
// user deleted stays as it was.
func (d *DB) SeedChats(ctx context.Context, deviceID string, chats []KnownChat) error {
	ordered := slices.Clone(chats)
	// Stable: two entries of one JID keep their order, and the last name wins.
	slices.SortStableFunc(ordered, func(a, b KnownChat) int { return strings.Compare(a.JID, b.JID) })
	var groups, people []KnownChat
	for _, chat := range ordered {
		if !isConversation(chat.JID) {
			logNotConversation(deviceID, "")
			continue
		}
		if chat.IsGroup {
			groups = append(groups, chat)
		} else {
			people = append(people, chat)
		}
	}
	if len(groups) > 0 {
		jids := make([]string, 0, len(groups))
		for _, chat := range groups {
			jids = append(jids, chat.JID)
		}
		err := ignoreGone(d.inInboundTx(ctx, deviceID, func(tx pgx.Tx) error {
			if _, err := tx.Exec(ctx, `
				SELECT id FROM chat WHERE device_id = $1 AND jid = ANY($2)
				ORDER BY id FOR UPDATE`, deviceID, jids); err != nil {
				return err
			}
			for _, chat := range groups {
				if err := seedChat(ctx, tx, deviceID, chat); err != nil {
					return err
				}
			}
			return nil
		}))
		if err != nil {
			return err
		}
	}
	// One person chat that cannot be written is skipped, not the rest; many in
	// a row is the database, not the chats: it stops.
	const maxFailuresInARow = 20
	skipped, inARow := 0, 0
	var first error
	for _, chat := range people {
		if err := ctx.Err(); err != nil {
			return err
		}
		err := ignoreGone(d.inInboundTx(ctx, deviceID, func(tx pgx.Tx) error {
			return seedChat(ctx, tx, deviceID, chat)
		}))
		if err == nil {
			inARow = 0
			continue
		}
		if ctx.Err() != nil {
			return err
		}
		slog.Warn("skipped a chat of the seed", "deviceId", deviceID, "error", err)
		skipped++
		inARow++
		if first == nil {
			first = err
		}
		if inARow >= maxFailuresInARow {
			return fmt.Errorf("stopped the seed after %d chats failed in a row: %w", inARow, err)
		}
	}
	if first != nil {
		return fmt.Errorf("skipped %d chats of the seed: %w", skipped, first)
	}
	return nil
}

// seedChat writes one chat of the seed (a person's with its contact), unless
// it is of a deleted chat or contact.
func seedChat(ctx context.Context, tx pgx.Tx, deviceID string, chat KnownChat) error {
	dropped, err := inboundDropped(ctx, tx, deviceID, chat.Chat)
	if err != nil || dropped {
		return err
	}
	stored, err := upsertChat(ctx, tx, deviceID, chat.Chat, chat.LastMessageAt, true)
	if err != nil || chat.LastInboundAt.IsZero() {
		return err
	}
	_, err = tx.Exec(ctx, `
		UPDATE chat SET last_inbound_at = GREATEST(last_inbound_at, $2)
		WHERE id = $1`,
		stored.ID, utc(chat.LastInboundAt))
	return err
}

func (d *DB) SetChatName(ctx context.Context, deviceID, jid, name string) error {
	_, err := d.pool.Exec(ctx, `
		UPDATE chat SET name = $3, updated_at = now() WHERE device_id = $1 AND jid = $2`,
		deviceID, jid, nullable(name))
	return err
}

// StoredMessage is what quoting, reacting, deleting and fetching media need.
type StoredMessage struct {
	ChatJID   string
	WaID      string
	SenderJID string
	// Raw is empty once the message is deleted, or its original was purged.
	Raw string
	// Outbound is a message of ours, sent through Pingo or typed on the phone.
	Outbound bool
	Deleted  bool
}

// storedColumns are read by scanStored, in its order.
const storedColumns = `c.jid, m.wa_message_id, coalesce(m.sender_jid, ''), coalesce(m.raw, ''),
	m.type = 'OUTBOUND', m.deleted_at IS NOT NULL`

func scanStored(row pgx.Row) (StoredMessage, error) {
	var m StoredMessage
	err := row.Scan(&m.ChatJID, &m.WaID, &m.SenderJID, &m.Raw, &m.Outbound, &m.Deleted)
	if errors.Is(err, pgx.ErrNoRows) {
		err = ErrNotFound
	}
	return m, err
}

// FindMessage loads a message by its Pingo id, deleted or without its original
// too: whoever needs Raw checks it.
func (d *DB) FindMessage(ctx context.Context, deviceID, id string) (StoredMessage, error) {
	return scanStored(d.pool.QueryRow(ctx, `
		SELECT `+storedColumns+`
		FROM message m JOIN chat c ON c.id = m.chat_id
		WHERE m.device_id = $1 AND m.id = $2 AND m.wa_message_id IS NOT NULL`, deviceID, id))
}

// FindOwnByWaID answers a retry: someone could not decrypt what we sent.
func (d *DB) FindOwnByWaID(ctx context.Context, deviceID, waID string) (StoredMessage, error) {
	return scanStored(d.pool.QueryRow(ctx, `
		SELECT `+storedColumns+`
		FROM message m JOIN chat c ON c.id = m.chat_id
		WHERE m.device_id = $1 AND m.wa_message_id = $2 AND m.type = 'OUTBOUND'
		  AND m.raw IS NOT NULL
		LIMIT 1`, deviceID, waID))
}
