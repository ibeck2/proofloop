-- 076　代表者承認の統一と、学生の新規申込を受け付けられる団体の判定。
-- 023・036 の承認を同じ処理に集約する。旧申請や organizations.user_id を
-- 根拠にした既存権限の一括補完は行わない。既存行は運営が個別に確認する。

BEGIN;

-- 受付開始は代表者が明示的に行う。029の列単位のUPDATE許可には加えない。
ALTER TABLE public.organizations
  ADD COLUMN IF NOT EXISTS applications_open boolean NOT NULL DEFAULT false;
COMMENT ON COLUMN public.organizations.applications_open IS
  '代表者の新規申込受付設定。実際の受付可否は club_accepts_applications で判定。';

-- 通常申請は専用リンクの送達先を捏造せずに記録する。専用リンクで使える
-- 4種類は028のまま。通常申請で発行・申請中のトークンは作れない。
ALTER TABLE public.organization_claims DROP CONSTRAINT organization_claims_channel_check;
ALTER TABLE public.organization_claims ADD CONSTRAINT organization_claims_channel_check
  CHECK (channel IN ('x','instagram','website','line')
         OR (channel = 'admin_request' AND status IN ('approved','revoked')));

-- 運営窓口は lib/organizations/directory.ts、仮名称は029に合わせる。
CREATE OR REPLACE FUNCTION public._is_club_listing(p_org uuid, p_name text, p_approved boolean)
RETURNS boolean LANGUAGE sql IMMUTABLE SET search_path = '' AS $$
  SELECT p_approved IS TRUE
    AND p_org <> '4003e084-8da8-4315-b0dc-3dcce3da42d0'::uuid
    AND btrim(coalesce(p_name, ''), E' \t\n\r　') NOT IN ('', '団体名');
$$;
REVOKE ALL ON FUNCTION public._is_club_listing(uuid,text,boolean)
  FROM PUBLIC, anon, authenticated, service_role;

-- 2経路の管理者RPC専用。呼出元が申請行をロックした後で団体行をロックし、
-- 競合する承認を直列化する。失敗時は変更前にエラーコードを返す。
CREATE OR REPLACE FUNCTION public._grant_club_claim(p_org uuid, p_applicant uuid, p_level text)
RETURNS text LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
DECLARE
  org public.organizations%ROWTYPE;
  is_full boolean := p_level = 'full';
BEGIN
  IF p_level IS NULL OR p_level NOT IN ('limited','full') THEN RETURN 'bad_level'; END IF;
  IF NOT EXISTS (SELECT 1 FROM auth.users u WHERE u.id = p_applicant AND u.deleted_at IS NULL) THEN
    RETURN 'applicant_gone';
  END IF;

  SELECT * INTO org FROM public.organizations WHERE id = p_org FOR UPDATE;
  IF NOT FOUND OR NOT public._is_club_listing(p_org, org.name, org.is_approved) THEN
    RETURN 'invalid';
  END IF;
  IF org.claim_status IS DISTINCT FROM 'unclaimed'
     OR EXISTS (SELECT 1 FROM public.organization_claims
                WHERE organization_id = p_org AND status = 'approved') THEN
    RETURN 'already_claimed';
  END IF;

  -- 既存の代表者や応募担当を限定承認で降格させない。承認前に運営が確認する。
  IF NOT is_full AND EXISTS (
    SELECT 1 FROM public.organization_members
    WHERE organization_id = p_org AND user_id = p_applicant
      AND (role IN ('owner','admin') OR can_manage_applications OR can_manage_members
           OR can_edit_profile OR can_manage_posts)
  ) THEN
    RETURN 'already_claimed';
  END IF;

  INSERT INTO public.organization_snapshots (organization_id, snapshot, reason, created_by)
    VALUES (p_org, to_jsonb(org), 'pre_claim', auth.uid());

  INSERT INTO public.organization_members (
    organization_id, user_id, role, can_edit_profile, can_manage_posts,
    can_manage_finance, can_manage_members, can_manage_applications
  ) VALUES (
    p_org, p_applicant, CASE WHEN is_full THEN 'owner' ELSE 'member' END,
    is_full, is_full, true, is_full, is_full
  )
  ON CONFLICT (organization_id, user_id) DO UPDATE SET
    role = excluded.role,
    can_edit_profile = excluded.can_edit_profile,
    can_manage_posts = excluded.can_manage_posts,
    can_manage_finance = excluded.can_manage_finance,
    can_manage_members = excluded.can_manage_members,
    can_manage_applications = excluded.can_manage_applications;

  -- 取消前の受付設定を次の代表者に引き継がない。
  UPDATE public.organizations SET claim_status = 'claimed', applications_open = false
    WHERE id = p_org;
  RETURN NULL;
END;
$$;
REVOKE ALL ON FUNCTION public._grant_club_claim(uuid,uuid,text)
  FROM PUBLIC, anon, authenticated, service_role;

-- 036 の専用リンク。判定・却下、監査記録、限定承認の権限を維持する。
CREATE OR REPLACE FUNCTION public.decide_claim(
  p_claim_id uuid, p_decision text, p_level text, p_note text, p_verdict text
)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  c public.organization_claims%ROWTYPE;
  failure text;
BEGIN
  IF auth.uid() IS NULL OR public.is_system_admin() IS NOT TRUE THEN
    RETURN jsonb_build_object('ok', false, 'error', 'forbidden');
  END IF;
  IF p_decision IS NULL OR p_decision NOT IN ('approve','reject') THEN
    RETURN jsonb_build_object('ok', false, 'error', 'bad_decision');
  END IF;
  IF p_verdict IS NULL OR p_verdict NOT IN ('green','red') THEN
    RETURN jsonb_build_object('ok', false, 'error', 'bad_verdict');
  END IF;

  SELECT * INTO c FROM public.organization_claims WHERE id = p_claim_id FOR UPDATE;
  IF NOT FOUND OR c.status IS DISTINCT FROM 'applied' OR c.revoked_at IS NOT NULL THEN
    RETURN jsonb_build_object('ok', false, 'error', 'invalid');
  END IF;
  IF p_decision = 'reject' THEN
    UPDATE public.organization_claims
      SET status = 'rejected', decided_by = auth.uid(), decided_at = now(),
          decision_note = p_note, signal_verdict = p_verdict
      WHERE id = c.id;
    RETURN jsonb_build_object('ok', true, 'decision', 'rejected');
  END IF;

  failure := public._grant_club_claim(c.organization_id, c.applicant_user_id, p_level);
  IF failure IS NOT NULL THEN
    RETURN jsonb_build_object('ok', false, 'error', failure);
  END IF;
  UPDATE public.organization_claims
    SET status = 'approved', granted_level = p_level, decided_by = auth.uid(),
        decided_at = now(), decision_note = p_note, signal_verdict = p_verdict
    WHERE id = c.id;
  RETURN jsonb_build_object('ok', true, 'decision', 'approved', 'level', p_level);
EXCEPTION WHEN unique_violation THEN
  RETURN jsonb_build_object('ok', false, 'error', 'already_claimed');
END;
$$;
REVOKE ALL ON FUNCTION public.decide_claim(uuid,text,text,text,text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.decide_claim(uuid,text,text,text,text) TO authenticated;

-- 023 の通常申請は運営が本人確認を終えた代表者の full 承認。
-- 新規団体、既掲載団体とも038の承認一覧・039の取消・異議申立てで扱える。
CREATE OR REPLACE FUNCTION public.approve_admin_request(target_request_id uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  req public.organization_admin_requests%ROWTYPE;
  org_id uuid;
  failure text;
BEGIN
  IF auth.uid() IS NULL OR public.is_system_admin() IS NOT TRUE THEN
    RAISE EXCEPTION 'forbidden: 運営管理者のみ承認できます';
  END IF;
  SELECT * INTO req FROM public.organization_admin_requests
    WHERE id = target_request_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'request_not_found: 申請がありません'; END IF;
  IF req.status IS DISTINCT FROM 'pending' THEN
    RAISE EXCEPTION 'not_pending: すでに処理済みです';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = req.user_id) THEN
    RAISE EXCEPTION 'applicant_no_profiles_row: 申請者のプロフィールがありません';
  END IF;
  IF nullif(btrim(req.proof_link), '') IS NULL THEN
    RAISE EXCEPTION 'proof_required: 本人確認リンクがありません';
  END IF;

  org_id := req.organization_id;
  IF org_id IS NULL THEN
    IF nullif(btrim(req.new_org_name), '') IS NULL
       OR nullif(btrim(req.new_org_university), '') IS NULL THEN
      RAISE EXCEPTION 'new_org_details_required: 新規団体名と大学名が必要です';
    END IF;
    INSERT INTO public.organizations (user_id, name, university, is_approved)
      VALUES (req.user_id, btrim(req.new_org_name), btrim(req.new_org_university), true)
      RETURNING id INTO org_id;
  END IF;

  failure := public._grant_club_claim(org_id, req.user_id, 'full');
  IF failure IS NOT NULL THEN
    -- 団体作成も含めてロールバックする。
    RAISE EXCEPTION '%: 団体の掲載・引き取り状態と申請者を確認してください', failure;
  END IF;

  INSERT INTO public.organization_claims (
    organization_id, channel, channel_is_unique, expires_at, status, applicant_user_id,
    applied_at, signals, decided_by, decided_at, granted_level
  ) VALUES (
    org_id, 'admin_request', false, now(), 'approved', req.user_id,
    req.created_at, jsonb_build_object('admin_request_id', req.id), auth.uid(), now(), 'full'
  );
  UPDATE public.organization_admin_requests
    SET organization_id = org_id, status = 'approved', updated_at = now()
    WHERE id = req.id;
  RETURN jsonb_build_object('ok', true, 'organization_id', org_id);
END;
$$;
REVOKE ALL ON FUNCTION public.approve_admin_request(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.approve_admin_request(uuid) TO authenticated;
COMMENT ON FUNCTION public.approve_admin_request(uuid) IS
  '通常申請の新設・既掲載団体を運営が本承認。代表者と承認記録を一括登録する。';

-- 023 は通常申請の RLS 未設定の環境がある。申請は本人が pending で作り、
-- 本人と運営が読む。画面で運営ができる直接更新は pending → rejected のみ。
-- 既存の許可ポリシーがあっても、対象行と更新列を限定する。
ALTER TABLE public.organization_admin_requests ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.organization_admin_requests FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT (organization_id, user_id, sns_type, proof_link, message,
                      new_org_name, new_org_university), UPDATE (status)
  ON public.organization_admin_requests TO authenticated;
DROP POLICY IF EXISTS club_request_access ON public.organization_admin_requests;
CREATE POLICY club_request_access ON public.organization_admin_requests
  FOR ALL TO authenticated
  USING (user_id = (SELECT auth.uid()) OR (SELECT public.is_system_admin()))
  WITH CHECK (user_id = (SELECT auth.uid()) OR (SELECT public.is_system_admin()));
DROP POLICY IF EXISTS club_request_read ON public.organization_admin_requests;
CREATE POLICY club_request_read ON public.organization_admin_requests
  AS RESTRICTIVE FOR SELECT TO authenticated
  USING (user_id = (SELECT auth.uid()) OR (SELECT public.is_system_admin()));
DROP POLICY IF EXISTS club_request_submit ON public.organization_admin_requests;
CREATE POLICY club_request_submit ON public.organization_admin_requests
  AS RESTRICTIVE FOR INSERT TO authenticated
  WITH CHECK (user_id = (SELECT auth.uid()) AND status = 'pending'
    AND nullif(btrim(proof_link), '') IS NOT NULL
    AND ((organization_id IS NOT NULL AND new_org_name IS NULL AND new_org_university IS NULL)
         OR (organization_id IS NULL AND nullif(btrim(new_org_name), '') IS NOT NULL
             AND nullif(btrim(new_org_university), '') IS NOT NULL)));
DROP POLICY IF EXISTS club_request_reject ON public.organization_admin_requests;
CREATE POLICY club_request_reject ON public.organization_admin_requests
  AS RESTRICTIVE FOR UPDATE TO authenticated
  USING (status = 'pending' AND (SELECT public.is_system_admin()))
  WITH CHECK (status = 'rejected' AND (SELECT public.is_system_admin()));

-- profiles の既存の本人・同僚向けポリシーを拡張せず、審査中の代表者だけを照合する。
CREATE OR REPLACE FUNCTION public.pending_club_request_profiles()
RETURNS TABLE (id uuid, full_name text, university text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT p.id, coalesce(nullif(btrim(p.full_name), ''), p.display_name), p.university
  FROM public.profiles p
  WHERE public.is_system_admin() IS TRUE
    AND EXISTS (SELECT 1 FROM public.organization_admin_requests req
                WHERE req.user_id=p.id AND req.status='pending');
$$;
REVOKE ALL ON FUNCTION public.pending_club_request_profiles() FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.pending_club_request_profiles() TO authenticated;

-- 受付判定は団体の掲載・本承認・受付設定と、現在の受取人を毎回突き合わせる。
-- 開始時の事前検査と既存応募の対応では受付設定自体を問わない。個人情報は返さない。
CREATE OR REPLACE FUNCTION public._club_intake_ready(p_org uuid, p_require_open boolean)
RETURNS boolean LANGUAGE sql STABLE SECURITY INVOKER SET search_path = '' AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.organizations o
    WHERE o.id = p_org AND o.claim_status = 'claimed'
      AND (NOT p_require_open OR o.applications_open)
      AND public._is_club_listing(o.id, o.name, o.is_approved)
      AND EXISTS (
        SELECT 1 FROM public.organization_claims c
        WHERE c.organization_id = o.id AND c.status = 'approved'
          AND c.granted_level = 'full' AND c.revoked_at IS NULL
      )
      AND EXISTS (
        SELECT 1 FROM public.organization_members m
        JOIN auth.users u ON u.id = m.user_id
        WHERE m.organization_id = o.id
          AND (m.role = 'owner' OR m.can_manage_applications IS TRUE)
          AND u.email_confirmed_at IS NOT NULL AND u.deleted_at IS NULL
          AND (u.banned_until IS NULL OR u.banned_until <= now())
      )
  );
$$;
REVOKE ALL ON FUNCTION public._club_intake_ready(uuid,boolean)
  FROM PUBLIC, anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION public.club_accepts_applications(p_org uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT public._club_intake_ready(p_org, true);
$$;
REVOKE ALL ON FUNCTION public.club_accepts_applications(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.club_accepts_applications(uuid)
  TO anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION public.club_has_active_recipients(p_org uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT public._club_intake_ready(p_org, false);
$$;
REVOKE ALL ON FUNCTION public.club_has_active_recipients(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.club_has_active_recipients(uuid)
  TO authenticated, service_role;

-- 自分が代表者かだけを返す。同じテーブルを参照する RLS の再帰を避ける。
CREATE OR REPLACE FUNCTION public.is_club_owner(p_org uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.organization_members m
    JOIN auth.users u ON u.id = m.user_id
    WHERE m.organization_id = p_org AND m.user_id = auth.uid() AND m.role = 'owner'
      AND u.email_confirmed_at IS NOT NULL AND u.deleted_at IS NULL
      AND (u.banned_until IS NULL OR u.banned_until <= now())
  );
$$;
REVOKE ALL ON FUNCTION public.is_club_owner(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_club_owner(uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.set_club_applications_open(p_org uuid, p_open boolean)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF p_org IS NULL OR p_open IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'error', 'invalid');
  END IF;
  IF NOT public.is_club_owner(p_org) THEN
    RETURN jsonb_build_object('ok', false, 'error', 'forbidden');
  END IF;

  PERFORM 1 FROM public.organizations WHERE id = p_org AND claim_status = 'claimed' FOR UPDATE;
  IF NOT FOUND OR (p_open AND NOT public._club_intake_ready(p_org, false)) THEN
    RETURN jsonb_build_object('ok', false, 'error', 'unavailable');
  END IF;
  UPDATE public.organizations SET applications_open = p_open WHERE id = p_org;
  RETURN jsonb_build_object('ok', true, 'applications_open', p_open);
END;
$$;
REVOKE ALL ON FUNCTION public.set_club_applications_open(uuid,boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_club_applications_open(uuid,boolean) TO authenticated;

-- 020 の admin も行を追加・編集できる。応募担当でない admin が自分を
-- 応募担当や owner に昇格できないよう、旧行と新行の両方を確認する。
-- 既存の役割・フラグは変更せず、以後の省略時だけ閲覧不可に統一する。
ALTER TABLE public.organization_members ALTER COLUMN can_manage_applications SET DEFAULT false;
ALTER TABLE public.organization_invitations ALTER COLUMN can_manage_applications SET DEFAULT false;
DROP POLICY IF EXISTS club_member_assign ON public.organization_members;
CREATE POLICY club_member_assign ON public.organization_members
  AS RESTRICTIVE FOR INSERT TO authenticated
  WITH CHECK ((role IS DISTINCT FROM 'owner' AND can_manage_applications IS NOT TRUE)
              OR public.is_club_owner(organization_id));
DROP POLICY IF EXISTS club_member_change ON public.organization_members;
CREATE POLICY club_member_change ON public.organization_members
  AS RESTRICTIVE FOR UPDATE TO authenticated
  USING ((role IS DISTINCT FROM 'owner' AND can_manage_applications IS NOT TRUE)
         OR public.is_club_owner(organization_id))
  WITH CHECK ((role IS DISTINCT FROM 'owner' AND can_manage_applications IS NOT TRUE)
              OR public.is_club_owner(organization_id));
DROP POLICY IF EXISTS club_member_leave ON public.organization_members;
CREATE POLICY club_member_leave ON public.organization_members
  AS RESTRICTIVE FOR DELETE TO authenticated
  USING (user_id = (SELECT auth.uid()) OR public.is_club_owner(organization_id)
         OR (role IS DISTINCT FROM 'owner' AND can_manage_applications IS NOT TRUE));

-- 招待時も同じ条件を適用する。送信者を別の代表者に偽れないようにする。
DROP POLICY IF EXISTS club_invite_assign ON public.organization_invitations;
CREATE POLICY club_invite_assign ON public.organization_invitations
  AS RESTRICTIVE FOR INSERT TO authenticated
  WITH CHECK (invited_by = (SELECT auth.uid())
    AND ((role IS DISTINCT FROM 'owner' AND can_manage_applications IS FALSE)
         OR public.is_club_owner(organization_id)));

-- 026 の受諾処理は SECURITY DEFINER で上の制約を通らない。旧招待や
-- 招待後の役割変更に備え、受諾時点でも送信者の権限を確認する。
CREATE OR REPLACE FUNCTION public.accept_organization_invitation(p_token uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  inv public.organization_invitations%ROWTYPE;
  recipient_email text;
BEGIN
  IF auth.uid() IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'error', 'not_authenticated');
  END IF;

  SELECT * INTO inv FROM public.organization_invitations WHERE token = p_token FOR UPDATE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'error', 'not_found');
  END IF;
  SELECT email INTO recipient_email FROM auth.users WHERE id = auth.uid();
  IF recipient_email IS NULL OR lower(btrim(recipient_email)) IS DISTINCT FROM lower(btrim(inv.email)) THEN
    RETURN jsonb_build_object('ok', false, 'error', 'email_mismatch');
  END IF;
  IF EXISTS (SELECT 1 FROM public.organization_members
             WHERE organization_id = inv.organization_id AND user_id = auth.uid()) THEN
    DELETE FROM public.organization_invitations WHERE token = p_token;
    RETURN jsonb_build_object('ok', true, 'already_member', true);
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.organization_members m
    JOIN auth.users u ON u.id = m.user_id
    WHERE m.organization_id = inv.organization_id AND m.user_id = inv.invited_by
      AND u.email_confirmed_at IS NOT NULL AND u.deleted_at IS NULL
      AND (u.banned_until IS NULL OR u.banned_until <= now())
      AND (m.role = 'owner' OR (m.role = 'admin' AND inv.role = 'admin'
           AND inv.can_manage_applications IS NOT TRUE))
  ) THEN
    RETURN jsonb_build_object('ok', false, 'error', 'not_found');
  END IF;

  INSERT INTO public.organization_members (
    organization_id, user_id, role, can_edit_profile, can_manage_posts,
    can_manage_members, can_manage_applications, can_manage_finance
  ) VALUES (
    inv.organization_id, auth.uid(), inv.role, coalesce(inv.can_edit_profile, false),
    coalesce(inv.can_manage_posts, true), coalesce(inv.can_manage_members, false),
    inv.role = 'owner' OR inv.can_manage_applications IS TRUE, coalesce(inv.can_manage_finance, false)
  );
  DELETE FROM public.organization_invitations WHERE token = p_token;
  RETURN jsonb_build_object('ok', true);
END;
$$;
REVOKE ALL ON FUNCTION public.accept_organization_invitation(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.accept_organization_invitation(uuid) TO authenticated;

COMMIT;
