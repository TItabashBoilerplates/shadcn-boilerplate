-- ============================================================================
-- account_verification.sql — 検証モード（検証フラグ）の DB 側の境界
--
-- ■ 何を守っているか（設計: docs/designs/verification-mode.md）
--   検証フラグの付いた財布の決済は sandbox（テスト）で、それ以外は配備の既定の環境で動く。
--   ここが壊れると「検証用ユーザーの決済が本番に飛ぶ」「誰でも自分にフラグを付けて
--   テストカードで買える」になり、どちらもアプリからは正常に見えたまま起きる。
--     1. フラグの有無だけで環境が決まる（付ければ sandbox、外せば既定）
--     2. 付け外しには運営者と理由が要る。存在しない財布には付かない
--     3. 表はクライアントから読み書きできない。付け外しと環境の判定は service_role だけ
--     4. 本人に見せるのは my_verification_accounts() だけ
--
-- ■ 何を守っていないか
--   「alice には alice のフラグだけが見える」という行レベルの挙動は、
--   supabase-test-helpers（tests.authenticate_as）を取り込むまで書けない
--   （.claude/skills/pgtap/SKILL.md。手で JWT クレームを組み立てない）。
-- ============================================================================

begin;

select plan(29);

-- ===== フィクスチャ（Auth Hook が public.users を作る） =====
insert into auth.users (id, email) values
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'verify-a@example.com'),
  ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', 'verify-b@example.com');

-- ===== 表はクライアントに見せない =====
select has_table('public', 'account_flags', 'public.account_flags が存在する');
select is(
  (select relrowsecurity from pg_class where oid = 'public.account_flags'::regclass),
  true,
  'RLS が有効になっている'
);
select policies_are(
  'public', 'account_flags', array[]::name[],
  'ポリシーは 1 本も無い（クライアントからは 1 行も見えない）'
);
select table_privs_are(
  'public', 'account_flags', 'anon', array[]::text[],
  'anon は表に何の権限も持たない'
);
select table_privs_are(
  'public', 'account_flags', 'authenticated', array[]::text[],
  'authenticated は表に何の権限も持たない（自分にフラグを付けられない）'
);

-- ===== 関数を呼べるロール =====
select function_privs_are(
  'public', 'billing_environment_of', array['uuid', 'text'], 'anon', array[]::text[],
  '環境の判定は anon から呼べない'
);
select function_privs_are(
  'public', 'billing_environment_of', array['uuid', 'text'], 'authenticated', array[]::text[],
  '環境の判定は authenticated から呼べない'
);
select function_privs_are(
  'public', 'billing_environment_of', array['uuid', 'text'], 'service_role', array['EXECUTE'],
  '環境の判定は service_role から呼べる'
);
select function_privs_are(
  'public', 'set_account_verification', array['uuid', 'boolean', 'text', 'text'], 'anon',
  array[]::text[],
  '付け外しは anon から呼べない'
);
select function_privs_are(
  'public', 'set_account_verification', array['uuid', 'boolean', 'text', 'text'], 'authenticated',
  array[]::text[],
  '付け外しは authenticated から呼べない'
);
select function_privs_are(
  'public', 'set_account_verification', array['uuid', 'boolean', 'text', 'text'], 'service_role',
  array['EXECUTE'],
  '付け外しは service_role から呼べる'
);
select function_privs_are(
  'public', 'my_verification_accounts', array[]::text[], 'anon', array[]::text[],
  '本人向けの表示は anon から呼べない'
);
select function_privs_are(
  'public', 'my_verification_accounts', array[]::text[], 'authenticated', array['EXECUTE'],
  '本人向けの表示は authenticated から呼べる'
);

-- ===== フラグが無ければ配備の既定の環境 =====
select is(
  public.billing_environment_of('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'production'),
  'production',
  'フラグが無い財布は、既定が production なら production'
);
select is(
  public.billing_environment_of('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'sandbox'),
  'sandbox',
  'フラグが無い財布は、既定が sandbox なら sandbox'
);
select throws_ok(
  $$ select public.billing_environment_of('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'staging') $$,
  '22023', null,
  '知らない既定の環境は拒否する（どちらかに倒さない）'
);

-- ===== 付ける =====
select is(
  public.set_account_verification(
    'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', true, ' operator@example.com ', ' 決済の通し確認 '
  ),
  true,
  'フラグを付けると true を返す'
);
select is(
  public.billing_environment_of('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'production'),
  'sandbox',
  'フラグの付いた財布は、既定が production でも sandbox'
);
select is(
  public.billing_environment_of('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', 'production'),
  'production',
  '他の財布の環境は変わらない'
);
select results_eq(
  $$ select set_by, reason from public.account_flags
     where account_id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa' and flag = 'verification' $$,
  $$ values ('operator@example.com'::text, '決済の通し確認'::text) $$,
  '付けた運営者と理由が行に残る（前後の空白は落とす）'
);
select is(
  public.set_account_verification(
    'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', true, 'operator@example.com', '二重に付ける'
  ),
  false,
  'すでに付いていれば何もせず false を返す'
);

-- ===== 付けられないもの =====
select throws_ok(
  $$ select public.set_account_verification(
       'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', true, 'operator@example.com', '   ') $$,
  '22023', null,
  '理由が空なら付けられない'
);
select throws_ok(
  $$ select public.set_account_verification(
       'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', true, '', '理由') $$,
  '22023', null,
  '運営者が空なら付けられない'
);
select throws_ok(
  $$ select public.set_account_verification(
       'cccccccc-cccc-4ccc-8ccc-cccccccccccc', true, 'operator@example.com', '理由') $$,
  'P0002', null,
  '存在しない財布には付けられない'
);
select throws_ok(
  $$ insert into public.account_flags (account_id, flag, reason, set_by)
     values ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', 'admin', '理由', 'operator') $$,
  '23514', null,
  '検証以外のフラグは作れない'
);

-- ===== 外す・消える =====
select is(
  public.set_account_verification(
    'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', false, 'operator@example.com', '確認が終わった'
  ),
  true,
  'フラグを外すと true を返す'
);
-- 別の文で読む（billing_environment_of は STABLE なので、同じ文の中の変更は見えない）
select is(
  public.billing_environment_of('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'production'),
  'production',
  'フラグを外すと既定の環境に戻る'
);

select lives_ok(
  $$ select public.set_account_verification(
       'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', true, 'operator@example.com', '削除の確認') $$,
  '別の財布にもフラグを付けられる'
);
delete from public.users where id = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
select is_empty(
  $$ select 1 from public.account_flags
     where account_id = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb' $$,
  'アカウントを消すとフラグも消える'
);

select * from finish();
rollback;
