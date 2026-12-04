-- 子システムが自分で持つデータ。ユーザーの正本は親（Supabase Auth）にあり、ここは user_id（JWT の sub）で参照するだけ。
-- 親の DB へは書かない（責務分離: .claude/rules/platform.md §2）
CREATE TABLE preferences (
  user_id TEXT PRIMARY KEY,
  data TEXT NOT NULL CHECK (json_valid(data)),
  updated_at TEXT NOT NULL
);
