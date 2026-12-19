import { sql } from 'drizzle-orm'
import { check, pgTable, primaryKey, text, timestamp, uuid } from 'drizzle-orm/pg-core'

import { users } from './schema.ts'

/**
 * アカウント（請求先の財布）に付ける運営用のフラグ。設計: docs/designs/verification-mode.md。
 *
 * - `verification`: 検証モード。この財布の決済は sandbox（Stripe のテストモード / ストアの Sandbox 購入）で動く。
 *   **分岐するのは環境（キー）だけ**で、価格・権利・画面は変えない。
 * - 行の有無がフラグの有無。付け外しは `public.set_account_verification`（`verification-flag` コマンド）だけが行う。
 * - アカウントを消すと一緒に消える（アカウントを作り直したら付け直す）。
 * - RLS 有効・ポリシー無し・anon / authenticated の権限無し。読み書きは SECURITY DEFINER 関数だけ。
 *
 * 財布は雛形では `users`（個人）。組織が請求先になるアプリは、`account_id` の参照先を
 * 請求先の表に変える（`PROJECT.md` の `tenancy`。docs/designs/verification-mode.md §3）。
 */
export const accountFlags = pgTable(
  'account_flags',
  {
    accountId: uuid('account_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    flag: text('flag').notNull(),
    /** 理由（必須）。 */
    reason: text('reason').notNull(),
    /** 付けた運営者（`verification-flag` の実行者や、管理画面の運営者 ID）。 */
    setBy: text('set_by').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true, precision: 3 }).notNull().defaultNow(),
  },
  (t) => [
    primaryKey({ columns: [t.accountId, t.flag] }),
    check('account_flags_flag_check', sql`${t.flag} in ('verification')`),
    check('account_flags_reason_check', sql`btrim(${t.reason}) <> ''`),
    check('account_flags_set_by_check', sql`btrim(${t.setBy}) <> ''`),
  ]
).enableRLS()
