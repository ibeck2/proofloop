-- 2027年度の入学準備専用。通常の認証、プロフィール、団体、就活データと結合しない。
-- Supabase Cron (pg_cron) を有効にしたプロジェクトで、管理者として適用する。
-- 運営が数える登録件数は confirmed のみ。pending は未確認、attempts は短期の送信制御のみ。
begin;

create schema freshers_private;
revoke all on schema freshers_private from public, anon, authenticated, service_role;

create table freshers_private.pending (
  confirm_digest text primary key check (confirm_digest ~ '^[0-9a-f]{64}$'),
  remove_digest text unique not null check (remove_digest ~ '^[0-9a-f]{64}$'),
  email text not null check (length(email) between 3 and 254 and email = lower(btrim(email))),
  school text not null check (school in ('waseda','keio','other')),
  housing text not null check (housing in ('home','solo','undecided')),
  requested_at timestamptz not null,
  consent_version text not null default 'freshers-2027-01',
  expires_at timestamptz not null
);
create index on freshers_private.pending (email);
create index on freshers_private.pending (expires_at);

create table freshers_private.confirmed (
  email text primary key,
  school text not null check (school in ('waseda','keio','other')),
  housing text not null check (housing in ('home','solo','undecided')),
  requested_at timestamptz not null,
  consent_version text not null,
  confirmed_at timestamptz not null,
  remove_digest text unique not null
);
create table freshers_private.attempts (
  source text not null check (source ~ '^[0-9a-f]{64}$'),
  recipient text not null check (recipient ~ '^[0-9a-f]{64}$'),
  at_time timestamptz not null
);
create index on freshers_private.attempts (recipient, at_time);
create index on freshers_private.attempts (source, at_time);
create index on freshers_private.attempts (at_time);

alter table freshers_private.pending enable row level security;
alter table freshers_private.confirmed enable row level security;
alter table freshers_private.attempts enable row level security;
revoke all on all tables in schema freshers_private from public, anon, authenticated, service_role;

-- 小規模な先行登録。判定と予約のDB処理だけを直列化し、メール配信はロック外。
create function public.freshers_request(
  p_email text, p_school text, p_housing text, p_confirm_digest text,
  p_remove_digest text, p_source text, p_recipient text
) returns text language plpgsql security definer set search_path = '' as $$
declare
  t timestamptz;
  deadline constant timestamptz := '2027-06-01 00:00:00+09';
begin
  perform pg_advisory_xact_lock(75002027);
  t := clock_timestamp();
  if t >= deadline then return 'closed'; end if;

  if (select count(*) from freshers_private.attempts where at_time > t - interval '24 hours') >= 1000
    or exists (
      select 1 from freshers_private.attempts
      where recipient = p_recipient and at_time > t - interval '24 hours'
      having count(*) >= 3 or max(at_time) > t - interval '5 minutes'
    )
    or exists (
      select 1 from freshers_private.attempts
      where source = p_source and at_time > t - interval '24 hours'
      having count(*) >= 40 or count(*) filter (where at_time > t - interval '10 minutes') >= 8
    )
  then return 'limited'; end if;

  insert into freshers_private.attempts (source, recipient, at_time) values (p_source, p_recipient, t);
  insert into freshers_private.pending
    (confirm_digest, remove_digest, email, school, housing, requested_at, expires_at)
  values
    (p_confirm_digest, p_remove_digest, p_email, p_school, p_housing, t, least(t + interval '24 hours', deadline));
  return 'ready';
end;
$$;

create function public.freshers_apply(p_action text, p_digest text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  t timestamptz;
  entry freshers_private.pending%rowtype;
  address text;
begin
  perform pg_advisory_xact_lock(75002027);
  t := clock_timestamp();

  if p_action = 'abort' then
    -- 送信障害の取り消しは該当の未確認レコードだけ。既存の確認済み登録を消さない。
    delete from freshers_private.pending where confirm_digest = p_digest;
    return jsonb_build_object('ok', true);
  elsif p_action = 'confirm' then
    select * into entry from freshers_private.pending
      where confirm_digest = p_digest and expires_at > t for update;
    if not found then return jsonb_build_object('ok', false); end if;

    insert into freshers_private.confirmed
      (email, school, housing, requested_at, consent_version, confirmed_at, remove_digest)
    values (entry.email, entry.school, entry.housing, entry.requested_at, entry.consent_version, t, entry.remove_digest)
    on conflict (email) do update set
      school = excluded.school, housing = excluded.housing, requested_at = excluded.requested_at,
      consent_version = excluded.consent_version, confirmed_at = excluded.confirmed_at,
      remove_digest = excluded.remove_digest;
    delete from freshers_private.pending where email = entry.email;
    return jsonb_build_object('ok', true, 'school', entry.school, 'housing', entry.housing);
  elsif p_action = 'remove' then
    -- 使用中の登録のリンク、または本人宛ての有効な未確認メールから停止できる。
    select email into address from freshers_private.confirmed where remove_digest = p_digest;
    if not found then
      select email into address from freshers_private.pending where remove_digest = p_digest and expires_at > t;
    end if;
    if address is null then return jsonb_build_object('ok', false); end if;
    delete from freshers_private.pending where email = address;
    delete from freshers_private.confirmed where email = address;
    return jsonb_build_object('ok', true);
  end if;
  return jsonb_build_object('ok', false);
end;
$$;

revoke all on function public.freshers_request(text,text,text,text,text,text,text) from public, anon, authenticated;
revoke all on function public.freshers_apply(text,text) from public, anon, authenticated;
grant execute on function public.freshers_request(text,text,text,text,text,text,text) to service_role;
grant execute on function public.freshers_apply(text,text) to service_role;

create function freshers_private.purge() returns void language plpgsql set search_path = '' as $$
begin
  perform pg_advisory_xact_lock(75002027);
  delete from freshers_private.pending where expires_at <= now();
  delete from freshers_private.attempts where at_time <= now() - interval '24 hours';
  if now() >= '2027-06-01 00:00:00+09'::timestamptz then
    delete from freshers_private.confirmed;
    delete from freshers_private.attempts;
  end if;
end;
$$;
revoke all on function freshers_private.purge() from public, anon, authenticated, service_role;

-- Cron: 確認期限と受付終了はRPC側で常に判定。物理削除は次の毎正時に実施。
select cron.schedule('proofloop-freshers-2027-purge', '0 * * * *', 'select freshers_private.purge()');
commit;
