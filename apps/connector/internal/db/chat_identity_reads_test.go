package db

import (
	"go/ast"
	"go/parser"
	"go/token"
	"os"
	"path/filepath"
	"regexp"
	"slices"
	"strconv"
	"strings"
	"testing"
)

// Who a person is (name, phone, photo) is read from the contact and its
// identities (contacts, Etapa 4b), never from the chat's identity columns:
// only their writers touch them until 4c drops them, and a group's name and
// photo stay on the chat. The API has its twin
// (apps/api/src/core/database/chat-identity-reads.spec.ts).

var identityColumns = []string{"phone", "bsuid", "igsid", "username", "name", "avatar_key", "avatar_checked_at"}

// allowedIdentityUses is, by function, the identity columns of chat it may
// name, and why.
var allowedIdentityUses = map[string]struct {
	columns []string
	why     string
}{
	"upsertChatRow":    {[]string{"name", "phone"}, "writes the chat's keys until 4c"},
	"DB.SetChatName":   {[]string{"name"}, "a group's name is the chat's"},
	"DB.RecheckAvatar": {[]string{"avatar_checked_at"}, "a group's photo is the chat's"},
}

var (
	sqlWord   = regexp.MustCompile(`\b(SELECT|UPDATE|INSERT|DELETE|FROM|WHERE|JOIN|SET)\b`)
	tableRef  = regexp.MustCompile(`(?i)\b(?:FROM|JOIN|UPDATE|INTO)\s+"?([a-z_][a-z0-9_]*)"?(?:\s+(?:AS\s+)?([a-z_][a-z0-9_]*))?`)
	qualified = regexp.MustCompile(`(?i)\b([a-z_][a-z0-9_]*)\."?([a-z_][a-z0-9_]*)"?`)
	word      = regexp.MustCompile(`(?i)[a-z_][a-z0-9_]*`)
	quoted    = regexp.MustCompile(`'[^']*'`)
	notAlias  = []string{"where", "set", "join", "left", "inner", "on", "order", "group", "limit",
		"using", "for", "returning", "values", "select", "default", "and", "or"}
)

// chatIdentityColumns returns the identity columns of chat that one SQL
// statement names: `alias.column` for an alias of chat, and a bare column when
// chat is its only table.
func chatIdentityColumns(sql string) []string {
	sql = quoted.ReplaceAllString(sql, "''")
	tables := map[string]string{}
	for _, m := range tableRef.FindAllStringSubmatch(sql, -1) {
		table := strings.ToLower(m[1])
		if slices.Contains(notAlias, table) {
			continue
		}
		tables[table] = table
		if m[2] != "" && !slices.Contains(notAlias, strings.ToLower(m[2])) {
			tables[m[2]] = table
		}
	}
	found := map[string]bool{}
	for _, m := range qualified.FindAllStringSubmatch(sql, -1) {
		if tables[m[1]] == "chat" && slices.Contains(identityColumns, m[2]) {
			found[m[2]] = true
		}
	}
	onlyChat := len(tables) > 0
	for _, table := range tables {
		onlyChat = onlyChat && table == "chat"
	}
	if onlyChat {
		// A word that is no `alias.column` and no call.
		for _, at := range word.FindAllStringIndex(sql, -1) {
			column := sql[at[0]:at[1]]
			qualifiedOrCalled := (at[0] > 0 && sql[at[0]-1] == '.') ||
				(at[1] < len(sql) && (sql[at[1]] == '(' || sql[at[1]] == '.'))
			if !qualifiedOrCalled && slices.Contains(identityColumns, column) {
				found[column] = true
			}
		}
	}
	columns := make([]string, 0, len(found))
	for column := range found {
		columns = append(columns, column)
	}
	slices.Sort(columns)
	return columns
}

func funcName(fn *ast.FuncDecl) string {
	if fn.Recv == nil || len(fn.Recv.List) == 0 {
		return fn.Name.Name
	}
	recv := fn.Recv.List[0].Type
	if star, ok := recv.(*ast.StarExpr); ok {
		recv = star.X
	}
	if ident, ok := recv.(*ast.Ident); ok {
		return ident.Name + "." + fn.Name.Name
	}
	return fn.Name.Name
}

// identityUses is, by function, the identity columns of chat that the SQL of
// the package's files names.
func identityUses(t *testing.T, dir string) map[string][]string {
	t.Helper()
	files, err := filepath.Glob(filepath.Join(dir, "*.go"))
	if err != nil {
		t.Fatal(err)
	}
	uses := map[string][]string{}
	fset := token.NewFileSet()
	for _, path := range files {
		if strings.HasSuffix(path, "_test.go") {
			continue
		}
		file, err := parser.ParseFile(fset, path, nil, 0)
		if err != nil {
			t.Fatal(err)
		}
		for _, decl := range file.Decls {
			fn, ok := decl.(*ast.FuncDecl)
			if !ok || fn.Body == nil {
				continue
			}
			ast.Inspect(fn.Body, func(node ast.Node) bool {
				lit, ok := node.(*ast.BasicLit)
				if !ok || lit.Kind != token.STRING {
					return true
				}
				sql, err := strconv.Unquote(lit.Value)
				if err != nil || !sqlWord.MatchString(sql) {
					return true
				}
				for _, column := range chatIdentityColumns(sql) {
					name := funcName(fn)
					if !slices.Contains(uses[name], column) {
						uses[name] = append(uses[name], column)
					}
				}
				return true
			})
		}
	}
	return uses
}

func TestOnlyTheAllowedFunctionsNameTheChatsIdentityColumns(t *testing.T) {
	dir, err := os.Getwd()
	if err != nil {
		t.Fatal(err)
	}
	uses := identityUses(t, dir)
	for name, columns := range uses {
		allowed := allowedIdentityUses[name]
		for _, column := range columns {
			if !slices.Contains(allowed.columns, column) {
				t.Errorf("%s names chat.%s: read who a person is from the contact", name, column)
			}
		}
	}
	for name, allowed := range allowedIdentityUses {
		for _, column := range allowed.columns {
			if !slices.Contains(uses[name], column) {
				t.Errorf("stale allowance: %s no longer names chat.%s", name, column)
			}
		}
	}
}

func TestTheGuardReadsSQLAsItIs(t *testing.T) {
	cases := map[string][]string{
		`SELECT c.name, m.content FROM chat c JOIN message m ON m.chat_id = c.id`: {"name"},
		`UPDATE chat SET avatar_key = NULL WHERE id = $1`:                         {"avatar_key"},
		`SELECT ct.name FROM chat c JOIN contact ct ON ct.id = c.contact_id`:      {},
		`SELECT name, phone FROM contact WHERE id = $1`:                           {},
		`INSERT INTO chat (id, phone) VALUES ($1, $2)
		 ON CONFLICT (device_id, jid) DO UPDATE SET phone = EXCLUDED.phone`: {"phone"},
		`SELECT id FROM chat WHERE jid = 'name'`: {},
	}
	for sql, want := range cases {
		if got := chatIdentityColumns(sql); !slices.Equal(got, want) {
			t.Errorf("%q: got %v, want %v", sql, got, want)
		}
	}
}
