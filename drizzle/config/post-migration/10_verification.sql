-- =============================================
-- Post-Migration SQL: 検証モード（検証フラグ）
-- =============================================
-- 設計: docs/designs/verification-mode.md
--
-- アカウント（請求先の財布）に検証フラグを付けると、その財布の決済だけが sandbox で動く。
-- 表（public.account_flags）はクライアントから読めず、読み書きはここの関数だけが行う。
--
-- 課金の表を足したら（mode: product）:
--   - 顧客・購入・契約の行に environment を記録する（発行時に確定。後からフラグが変わっても変えない）
--   - set_account_verification に「課金が進行中の財布は変更できない」検査を足す
--     （有効な契約・未完了の購入があるまま環境が変わると、Webhook が財布に届かなくなる）
-- =============================================

-- クライアント（anon / authenticated）には表を見せない。RLS もポリシー無しで有効。
REVOKE ALL ON TABLE public.account_flags FROM PUBLIC, anon, authenticated;

-- 財布の課金環境。フラグがあれば sandbox、無ければ配備の既定（呼び出し側が渡す）。
CREATE OR REPLACE FUNCTION public.billing_environment_of(p_account_id uuid, p_default text)
RETURNS text
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  IF p_default IS NULL OR p_default NOT IN ('production', 'sandbox') THEN
    RAISE EXCEPTION 'invalid_billing_environment' USING ERRCODE = '22023';
  END IF;
  IF EXISTS (
    SELECT 1 FROM public.account_flags f
    WHERE f.account_id = p_account_id AND f.flag = 'verification'
  ) THEN
    RETURN 'sandbox';
  END IF;
  RETURN p_default;
END;
$$;

-- 検証フラグの付け外し。変わったら true、すでにその状態なら false。
-- 運営者（p_set_by）と理由（p_reason）は必須。
CREATE OR REPLACE FUNCTION public.set_account_verification(
  p_account_id uuid,
  p_enabled boolean,
  p_set_by text,
  p_reason text
)
RETURNS boolean
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_has boolean;
BEGIN
  IF p_enabled IS NULL OR btrim(coalesce(p_set_by, '')) = '' OR btrim(coalesce(p_reason, '')) = '' THEN
    RAISE EXCEPTION 'reason_required' USING ERRCODE = '22023';
  END IF;
  -- 財布の行を排他ロックする。購入の開始側が同じ行を共有ロックすれば、付け外しと直列になる。
  PERFORM 1 FROM public.users u WHERE u.id = p_account_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'account_not_found' USING ERRCODE = 'P0002';
  END IF;
  SELECT EXISTS (
    SELECT 1 FROM public.account_flags f
    WHERE f.account_id = p_account_id AND f.flag = 'verification'
  ) INTO v_has;
  IF v_has = p_enabled THEN
    RETURN false;
  END IF;

  IF p_enabled THEN
    INSERT INTO public.account_flags (account_id, flag, reason, set_by)
    VALUES (p_account_id, 'verification', btrim(p_reason), btrim(p_set_by));
  ELSE
    DELETE FROM public.account_flags
    WHERE account_id = p_account_id AND flag = 'verification';
  END IF;
  RETURN true;
END;
$$;

-- ログイン中の本人から見える、検証フラグの付いた財布。
-- 画面が「本番」に見えたまま実際は検証モード、になるのを防ぐための表示用。
-- 組織が請求先になるアプリは、所属している組織の財布もここで返す。
CREATE OR REPLACE FUNCTION public.my_verification_accounts()
RETURNS SETOF uuid
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT f.account_id
  FROM public.account_flags f
  WHERE f.flag = 'verification'
    AND f.account_id = (SELECT auth.uid())
$$;

REVOKE ALL ON FUNCTION public.billing_environment_of(uuid, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.set_account_verification(uuid, boolean, text, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.my_verification_accounts() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.billing_environment_of(uuid, text) TO service_role;
GRANT EXECUTE ON FUNCTION public.set_account_verification(uuid, boolean, text, text) TO service_role;
GRANT EXECUTE ON FUNCTION public.my_verification_accounts() TO authenticated;
