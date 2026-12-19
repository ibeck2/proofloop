-- 077 新歓の応募・問い合わせ・応募者情報の権限
-- 076 の受付判定と、通知からブラウザ経由の団体連絡先取得を除く変更が前提。
-- 既存の問い合わせを応募に変換せず、各種別を1件ずつ保持する。
BEGIN;

-- 既存の応募に同意実績を後付けしない。新しい正式応募の時点だけで記録する。
ALTER TABLE public.applications ADD COLUMN IF NOT EXISTS sharing_consent_version text;

CREATE UNIQUE INDEX IF NOT EXISTS unique_proofloop_applicant_by_kind
  ON public.applications (user_id, organization_id, is_chat_only)
  WHERE user_id IS NOT NULL;
DROP INDEX IF EXISTS public.unique_proofloop_applicant;
CREATE INDEX IF NOT EXISTS idx_applications_org_chat_only
  ON public.applications (organization_id, is_chat_only);
CREATE INDEX IF NOT EXISTS idx_application_messages_app
  ON public.application_messages (application_id, created_at);

-- 古いセッションが残る場合も、送信者・受信担当者自身の状態を照合する。
CREATE OR REPLACE FUNCTION public.club_application_account_active()
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT EXISTS (
    SELECT 1 FROM auth.users u
    WHERE u.id = auth.uid()
      AND u.email_confirmed_at IS NOT NULL AND u.deleted_at IS NULL
      AND (u.banned_until IS NULL OR u.banned_until <= now())
  );
$$;
REVOKE EXECUTE ON FUNCTION public.club_application_account_active() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.club_application_account_active() TO authenticated;

-- 035 の admin 一律許可を廃止。旧 organizations.user_id は参照しない。
-- 065 の手動候補は、未claimでも承認済みで凍結のない団体なら従来どおり扱える。
CREATE OR REPLACE FUNCTION public.can_view_org_applications(p_org uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT public.club_application_account_active() AND EXISTS (
    SELECT 1 FROM public.organization_members m
    JOIN public.organizations o ON o.id = m.organization_id
    WHERE m.organization_id = p_org AND m.user_id = auth.uid()
      AND (m.role = 'owner' OR m.can_manage_applications IS TRUE)
      AND o.is_approved IS TRUE AND o.claim_status <> 'frozen'
  );
$$;
REVOKE EXECUTE ON FUNCTION public.can_view_org_applications(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.can_view_org_applications(uuid) TO authenticated;

ALTER TABLE public.applications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.application_messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Students can insert their own applications" ON public.applications;
CREATE POLICY "Students can insert their own applications"
  ON public.applications FOR INSERT TO authenticated
  WITH CHECK (
    user_id = (SELECT auth.uid())
    AND (SELECT public.club_application_account_active())
    AND public.club_accepts_applications(organization_id)
    AND status = 'active' AND source = 'ProofLoop'
    AND manual_name IS NULL AND manual_university IS NULL
    AND priority = '未設定'
    AND (
      (is_chat_only IS FALSE AND current_step = '新規応募'
       AND sharing_consent_version = 'club-entry-v1'
       AND char_length(coalesce(applicant_message, '')) <= 1000)
      OR (is_chat_only IS TRUE AND current_step = 'メッセージ'
          AND applicant_message IS NULL AND sharing_consent_version IS NULL)
    )
  );

DROP POLICY IF EXISTS "Club admins can insert manual applications" ON public.applications;
CREATE POLICY "Club admins can insert manual applications"
  ON public.applications FOR INSERT TO authenticated
  WITH CHECK (
    user_id IS NULL AND is_chat_only IS FALSE AND sharing_consent_version IS NULL
    AND nullif(btrim(manual_name), '') IS NOT NULL
    AND public.can_view_org_applications(organization_id)
  );

-- 受付の一時停止中も、既存応募の選考や連絡は継続可能。
-- 団体の凍結・承認取消後は学生本人の応募・会話履歴だけを維持する。
DROP POLICY IF EXISTS "Club admins can view applications to their club" ON public.applications;
CREATE POLICY "Club admins can view applications to their club"
  ON public.applications FOR SELECT TO authenticated
  USING (
    public.can_view_org_applications(organization_id)
    AND (user_id IS NULL OR public.club_has_active_recipients(organization_id))
  );

DROP POLICY IF EXISTS "Club admins can update applications to their club" ON public.applications;
CREATE POLICY "Club admins can update applications to their club"
  ON public.applications FOR UPDATE TO authenticated
  USING (
    public.can_view_org_applications(organization_id)
    AND (user_id IS NULL OR public.club_has_active_recipients(organization_id))
  );

-- RLS だけで更新を許すと手動候補を任意の学生の応募に書き換えられる。
-- 主キー・宛先・応募者・応募文・種別・送信者・本文・時刻の直接指定を制限。
REVOKE INSERT, UPDATE ON TABLE public.applications, public.application_messages
  FROM PUBLIC, anon, authenticated;
GRANT INSERT (user_id, organization_id, status, current_step, applicant_message,
              priority, manual_name, manual_university, source, is_chat_only, sharing_consent_version)
  ON public.applications TO authenticated;
GRANT UPDATE (status, current_step, priority) ON public.applications TO authenticated;
GRANT INSERT (application_id, sender_id, is_from_club, content)
  ON public.application_messages TO authenticated;
GRANT UPDATE (read_at) ON public.application_messages TO authenticated;

-- 既存の更新トリガーは送信者の権限で動く。列権限の縮小後も、学生・担当者とも
-- メッセージの追加に成功した場合だけ、該当スレッドの時刻をDB側で更新する。
CREATE OR REPLACE FUNCTION public.update_last_message_at()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF TG_TABLE_SCHEMA <> 'public' OR TG_TABLE_NAME <> 'application_messages'
      OR TG_OP <> 'INSERT' THEN
    RAISE EXCEPTION 'Unexpected message trigger context';
  END IF;
  UPDATE public.applications
    SET last_message_at = greatest(last_message_at, NEW.created_at)
    WHERE id = NEW.application_id;
  RETURN NEW;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.update_last_message_at() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS trigger_update_last_message_at ON public.application_messages;
CREATE TRIGGER trigger_update_last_message_at AFTER INSERT ON public.application_messages
  FOR EACH ROW EXECUTE FUNCTION public.update_last_message_at();

-- 035 のメッセージ閲覧は上の applications の RLS と担当判定を既に通る。
-- 双方の送信は有効な受取人がいる間だけ。学生・団体間の送信者種別の偽装も防ぐ。
DROP POLICY IF EXISTS "Students can send messages" ON public.application_messages;
CREATE POLICY "Students can send messages"
  ON public.application_messages FOR INSERT TO authenticated
  WITH CHECK (
    sender_id = (SELECT auth.uid()) AND is_from_club IS FALSE
    AND (SELECT public.club_application_account_active())
    AND EXISTS (
      SELECT 1 FROM public.applications a
      WHERE a.id = application_messages.application_id AND a.user_id = (SELECT auth.uid())
        AND public.club_has_active_recipients(a.organization_id)
    )
  );

DROP POLICY IF EXISTS "Club admins can send messages" ON public.application_messages;
CREATE POLICY "Club admins can send messages"
  ON public.application_messages FOR INSERT TO authenticated
  WITH CHECK (
    sender_id = (SELECT auth.uid()) AND is_from_club IS TRUE
    AND EXISTS (
      SELECT 1 FROM public.applications a
      WHERE a.id = application_messages.application_id AND a.user_id IS NOT NULL
        AND public.can_view_org_applications(a.organization_id)
        AND public.club_has_active_recipients(a.organization_id)
    )
  );

DROP POLICY IF EXISTS "Students can update read_at" ON public.application_messages;
CREATE POLICY "Students can update read_at"
  ON public.application_messages FOR UPDATE TO authenticated
  USING (
    is_from_club IS TRUE AND EXISTS (
      SELECT 1 FROM public.applications a
      WHERE a.id = application_messages.application_id AND a.user_id = (SELECT auth.uid())
    )
  );

DROP POLICY IF EXISTS "Club admins can update read_at" ON public.application_messages;
CREATE POLICY "Club admins can update read_at"
  ON public.application_messages FOR UPDATE TO authenticated
  USING (
    is_from_club IS FALSE AND EXISTS (
      SELECT 1 FROM public.applications a
      WHERE a.id = application_messages.application_id
        AND public.can_view_org_applications(a.organization_id)
        AND public.club_has_active_recipients(a.organization_id)
    )
  );

-- 本人・同僚としての閲覧は維持。旧管理者・全メンバーを許可する経路は両方閉じる。
-- 問い合わせだけではプロフィールを開示しない。通知先の検索はサーバー側で行う。
DROP POLICY IF EXISTS "Applicants can view club admin profiles" ON public.profiles;
DROP FUNCTION IF EXISTS public.get_owner_user_ids_for_applied_orgs(uuid);
DROP POLICY IF EXISTS "Club admins can view profiles of their applicants" ON public.profiles;
DROP POLICY IF EXISTS "Clubs can view applicant profiles" ON public.profiles;

-- 一般の profiles SELECT 権限は拡張しない。正式応募で共有に同意した項目だけを
-- 当該団体の現役担当者に返す。別の連絡先、実名、卒業年度などは対象外。
CREATE OR REPLACE FUNCTION public.club_applicant_profiles(p_org uuid)
RETURNS TABLE (
  id uuid, display_name text, university text, faculty text, enrollment_year text, email text
)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT p.id, p.display_name, p.university, p.faculty, p.enrollment_year, p.email
  FROM public.applications a
  JOIN public.profiles p ON p.id = a.user_id
  WHERE a.organization_id = p_org AND a.is_chat_only IS FALSE
    AND a.sharing_consent_version = 'club-entry-v1'
    AND ((a.created_at AT TIME ZONE 'Asia/Tokyo') + interval '1 year') > (now() AT TIME ZONE 'Asia/Tokyo')
    AND public.can_view_org_applications(p_org)
    AND public.club_has_active_recipients(p_org);
$$;
REVOKE EXECUTE ON FUNCTION public.club_applicant_profiles(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.club_applicant_profiles(uuid) TO authenticated;

COMMIT;
