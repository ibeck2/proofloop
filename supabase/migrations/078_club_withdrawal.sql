-- 077 の同意版が記録された新しい入会応募だけが対象。旧応募や別の質問スレッドは変更しない。
-- Supabase Cron が前提。データの削除対象と復旧方法を試験環境で確認してから適用する。
BEGIN;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint c
    WHERE c.conrelid = 'public.application_messages'::regclass
      AND c.confrelid = 'public.applications'::regclass AND c.contype = 'f'
      AND c.confdeltype = 'c'
      AND c.conkey = ARRAY[(SELECT attnum FROM pg_attribute
        WHERE attrelid = c.conrelid AND attname = 'application_id')]
      AND c.confkey = ARRAY[(SELECT attnum FROM pg_attribute
        WHERE attrelid = c.confrelid AND attname = 'id')]
  ) THEN
    RAISE EXCEPTION 'application_messages.application_id must cascade from applications.id';
  END IF;
END;
$$;

CREATE INDEX club_v1_retention ON public.applications (created_at)
WHERE sharing_consent_version = 'club-entry-v1' AND is_chat_only IS FALSE AND user_id IS NOT NULL;

-- 別団体の応募、他人の応募、問い合わせの識別子では削除できない。受付停止後でも撤回できる。
CREATE FUNCTION public.withdraw_club_application(p_application uuid)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF NOT public.club_application_account_active() THEN RETURN FALSE; END IF;
  DELETE FROM public.applications a
    WHERE a.id = p_application AND a.user_id = auth.uid() AND a.is_chat_only IS FALSE
      AND a.sharing_consent_version = 'club-entry-v1';
  RETURN FOUND;
END;
$$;
REVOKE ALL ON FUNCTION public.withdraw_club_application(uuid) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.withdraw_club_application(uuid) TO authenticated;

-- JST の申込時刻から暦年で1年。閏日も翌年2月末になるよう、申込時刻に1年を加算する。
CREATE SCHEMA club_entry_private;
REVOKE ALL ON SCHEMA club_entry_private FROM PUBLIC, anon, authenticated, service_role;
CREATE FUNCTION club_entry_private.purge() RETURNS bigint
LANGUAGE plpgsql SET search_path = '' AS $$
DECLARE removed bigint;
BEGIN
  DELETE FROM public.applications a
    WHERE a.sharing_consent_version = 'club-entry-v1'
      AND a.user_id IS NOT NULL AND a.is_chat_only IS FALSE
      AND ((a.created_at AT TIME ZONE 'Asia/Tokyo') + interval '1 year') <= (now() AT TIME ZONE 'Asia/Tokyo');
  GET DIAGNOSTICS removed = ROW_COUNT;
  RETURN removed;
END;
$$;
REVOKE ALL ON FUNCTION club_entry_private.purge() FROM PUBLIC, anon, authenticated, service_role;

-- 次の定期削除を待つ間も期限が過ぎた新規応募を表示しない。
CREATE POLICY club_entry_within_term ON public.applications AS RESTRICTIVE FOR ALL TO authenticated
  USING (sharing_consent_version IS DISTINCT FROM 'club-entry-v1'
    OR ((created_at AT TIME ZONE 'Asia/Tokyo') + interval '1 year') > (now() AT TIME ZONE 'Asia/Tokyo'));

SELECT cron.schedule('proofloop-club-v1-purge','0 * * * *','select club_entry_private.purge()');
COMMIT;
