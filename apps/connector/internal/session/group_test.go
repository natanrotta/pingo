package session

import (
	"testing"

	"go.mau.fi/whatsmeow/types"
	"go.mau.fi/whatsmeow/types/events"
)

func TestAGroupGetsItsNewName(t *testing.T) {
	h := newHarness(t)
	group := types.NewJID("120363", types.GroupServer)
	_, err := h.conn.Exec(t.Context(), `
		INSERT INTO chat (id, account_id, device_id, jid, is_group, name, updated_at)
		SELECT gen_random_uuid()::text, account_id, id, $2, true, 'Time', now() FROM device WHERE id = $1`,
		h.id, group.String())
	if err != nil {
		t.Fatal(err)
	}
	name := func() (name string) {
		t.Helper()
		err := h.conn.QueryRow(t.Context(), `SELECT name FROM chat WHERE device_id = $1`, h.id).Scan(&name)
		if err != nil {
			t.Fatal(err)
		}
		return
	}
	for _, step := range []struct {
		name *types.GroupName
		want string
	}{
		{&types.GroupName{Name: "Vendas"}, "Vendas"},
		{nil, "Vendas"}, // something else changed in it
		{&types.GroupName{}, "Vendas"},
	} {
		if !h.dispatch(h.client, &events.GroupInfo{JID: group, Name: step.name}) {
			t.Error("the event would come again")
		}
		if got := name(); got != step.want {
			t.Errorf("the group is called %q, want %q", got, step.want)
		}
	}
}
