-- D1（SQLite）。日時は UTC の ISO 8601 文字列で持つ（.claude/rules/datetime.md）
CREATE TABLE notes (
  id TEXT PRIMARY KEY,
  body TEXT NOT NULL CHECK (length(body) BETWEEN 1 AND 2000),
  created_at TEXT NOT NULL
);

-- keyset ページングのソートキー（created_at desc, id desc）に合わせた index
CREATE INDEX notes_created_at_id ON notes (created_at DESC, id DESC);
