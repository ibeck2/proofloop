-- Admin approvals keep the applicant-facing request separate from the operator's decision.
-- Existing requests, members and directory entries are unchanged by this migration.
alter table public.organization_admin_requests
  add column reviewed_by uuid references auth.users(id) on delete set null,
  add column approved_role text check (approved_role in ('owner','admin')),
  add column resolved_organization_id uuid references public.organizations(id) on delete set null;

-- Only the review functions can make a decision. The existing public-facing page can
-- still submit a pending application and read its own status.
create policy pl_requests_read_v87 on public.organization_admin_requests as restrictive
  for select to authenticated using (user_id=auth.uid() or public.is_system_admin());
create policy pl_requests_submit_v87 on public.organization_admin_requests as restrictive
  for insert to authenticated with check (
    user_id=auth.uid() and status='pending' and reviewed_by is null
    and approved_role is null and resolved_organization_id is null);
create policy pl_requests_decide_v87 on public.organization_admin_requests as restrictive
  for update to authenticated using (false);
create policy pl_requests_keep_v87 on public.organization_admin_requests as restrictive
  for delete to authenticated using (false);

-- An operator does not need to join the applicant's club to see verification material.
create function public.list_club_requests_v87() returns jsonb
language plpgsql stable security definer set search_path='' as $$
begin
  if not public.is_system_admin() then raise exception 'forbidden' using errcode='42501'; end if;
  return (select coalesce(jsonb_agg(jsonb_build_object(
    'id',r.id,'organization_id',r.organization_id,'user_id',r.user_id,
    'proof_link',r.proof_link,'sns_type',r.sns_type,'message',r.message,
    'status',r.status,'created_at',r.created_at,'new_org_name',r.new_org_name,
    'new_org_university',r.new_org_university,'self',r.user_id=auth.uid(),
    'profile_exists',p.id is not null,'confirmed',u.email_confirmed_at is not null,
    'profiles',jsonb_build_object('full_name',coalesce(nullif(p.full_name,''),p.display_name),
      'university',p.university,'contact_email',p.contact_email),
    'organizations',jsonb_build_object('name',o.name),
    'university',o.university,'approved',o.is_approved,'claim_status',o.claim_status,
    'has_owner',exists(select from public.organization_members m where m.organization_id=o.id and m.role='owner'),
    'current_role',(select m.role from public.organization_members m where m.organization_id=o.id and m.user_id=r.user_id),
    'pending_claim',exists(select from public.organization_claims c where c.organization_id=o.id and c.status='applied')
  ) order by r.created_at,r.id),'[]'::jsonb)
    from public.organization_admin_requests r
    left join public.profiles p on p.id=r.user_id
    left join auth.users u on u.id=r.user_id
    left join public.organizations o on o.id=r.organization_id
    where r.status='pending');
end; $$;

create function public.review_club_request_v87(p_request_id uuid,p_action text,p_proof_checked boolean)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  actor uuid:=auth.uid();
  req public.organization_admin_requests%rowtype;
  org public.organizations%rowtype;
  prior_role text;
  granted text;
  decision_time timestamptz;
begin
  if actor is null or not public.is_system_admin() then raise exception 'forbidden' using errcode='42501'; end if;
  if p_action is null or p_action not in ('owner','admin','create','reject') then raise exception 'invalid_action'; end if;
  select * into req from public.organization_admin_requests where id=p_request_id for update;
  if not found or req.status is distinct from 'pending' then raise exception 'not_pending'; end if;
  if p_action='reject' then
    update public.organization_admin_requests set status='rejected',reviewed_by=actor,updated_at=now() where id=req.id;
    return jsonb_build_object('ok',true,'decision','rejected');
  end if;
  if actor=req.user_id then raise exception 'self_review'; end if;
  if p_proof_checked is not true or coalesce(btrim(req.proof_link),'') !~* '^https?://[^[:space:]]+$' then
    raise exception 'proof_required';
  end if;
  if not exists(select from public.profiles p join auth.users u on u.id=p.id
                where p.id=req.user_id and u.email_confirmed_at is not null) then
    raise exception 'applicant_not_ready';
  end if;
  if p_action='create' then
    if req.organization_id is not null or nullif(btrim(req.new_org_name),'') is null then raise exception 'invalid_action'; end if;
    -- Different requests for the same new club can be reviewed simultaneously.
    perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext(lower(btrim(req.new_org_name))),
      pg_catalog.hashtext(lower(btrim(coalesce(req.new_org_university,'')))));
    if exists(select from public.organizations o where lower(btrim(o.name))=lower(btrim(req.new_org_name))
      and lower(btrim(coalesce(o.university,'')))=lower(btrim(coalesce(req.new_org_university,'')))) then
      raise exception 'duplicate_club';
    end if;
    insert into public.organizations(user_id,name,university,is_approved,claim_status)
      values(req.user_id,btrim(req.new_org_name),nullif(btrim(req.new_org_university),''),true,'unclaimed')
      returning * into org;
  else
    if req.organization_id is null then raise exception 'invalid_action'; end if;
    select * into org from public.organizations where id=req.organization_id for update;
    if not found or org.claim_status='frozen' or org.is_approved is not true then raise exception 'club_unavailable'; end if;
    select role into prior_role from public.organization_members
      where organization_id=org.id and user_id=req.user_id for update;
  end if;
  decision_time:=clock_timestamp();
  if p_action in ('create','owner') then
    if p_action='owner' and req.message like '【希望権限：管理者】%' then raise exception 'staff_only'; end if;
    if org.claim_status is distinct from 'unclaimed'
       or exists(select from public.organization_members m where m.organization_id=org.id and m.role='owner')
       or exists(select from public.organization_claims c where c.organization_id=org.id and c.status in ('applied','approved'))
    then raise exception 'claim_conflict'; end if;

    -- Keep the original listing and a real approval record for the existing dispute/revocation UI.
    insert into public.organization_snapshots(organization_id,snapshot,reason,created_by)
      values(org.id,to_jsonb(org),'pre_claim',actor);
    insert into public.organization_claims(organization_id,channel,channel_is_unique,status,expires_at,
      applicant_user_id,applicant_role,applied_at,signals,granted_level,decided_by,decided_at,decision_note)
    values(org.id,case when req.sns_type ilike '%twitter%' or req.sns_type ilike 'x%' then 'x'
      when req.sns_type ilike '%instagram%' then 'instagram' when req.proof_link ilike '%line.me/%' then 'line'
      else 'website' end,false,'approved',decision_time,req.user_id,'代表者',req.created_at,
      jsonb_build_object('source','admin_request','request_id',req.id),'full',actor,decision_time,'管理者申請で代表権を確認');
    granted:='owner';
    insert into public.organization_members(organization_id,user_id,role,can_edit_profile,can_manage_posts,
        can_manage_members,can_manage_applications,can_manage_finance)
      values(org.id,req.user_id,'owner',true,true,true,true,true)
      on conflict (organization_id,user_id) do update set role='owner',can_edit_profile=true,
        can_manage_members=true,can_manage_finance=true,can_manage_posts=true,can_manage_applications=true;
    update public.organizations set claim_status='claimed' where id=org.id;
  else
    if prior_role in ('owner','admin') then raise exception 'already_manager'; end if;
    granted:='admin';
    -- Deliberate additional manager approval. Preserve separately assigned finance rights.
    insert into public.organization_members(organization_id,user_id,role)
      values(org.id,req.user_id,'admin')
      on conflict(organization_id,user_id) do update set role='admin'
        where public.organization_members.role='member';
    if not found then raise exception 'already_manager'; end if;
  end if;
  update public.organization_admin_requests set status='approved',updated_at=decision_time,
    approved_role=granted,reviewed_by=actor,resolved_organization_id=org.id where id=req.id;
  return jsonb_build_object('ok',true,'decision','approved','organization_id',org.id,'role',granted);
end; $$;

-- Existing callers keep the additional-admin flow. An existing club is never auto-promoted.
create or replace function public.approve_admin_request(target_request_id uuid) returns jsonb
language plpgsql security definer set search_path='' as $$
declare action_name text;
begin
  if not public.is_system_admin() then raise exception 'forbidden' using errcode='42501'; end if;
  select case when organization_id is null then 'create' else 'admin' end into action_name
    from public.organization_admin_requests where id=target_request_id;
  if not found then raise exception 'not_pending'; end if;
  return public.review_club_request_v87(target_request_id,action_name,true);
end; $$;
revoke all on function public.review_club_request_v87(uuid,text,boolean),
 public.list_club_requests_v87(),public.approve_admin_request(uuid) from public, anon;
grant execute on function public.review_club_request_v87(uuid,text,boolean),
 public.list_club_requests_v87(),public.approve_admin_request(uuid) to authenticated;

-- Limited handovers never receive write access to accounting by default.
CREATE OR REPLACE FUNCTION public.decide_claim(p_claim_id uuid, p_decision text, p_level text, p_note text, p_verdict text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  c public.organization_claims%ROWTYPE;
  org_status text;
  can_members boolean;
  can_apps boolean;
  can_profile boolean;
  can_posts boolean;
  member_role text;
BEGIN
  IF NOT public.is_system_admin() THEN
    RETURN jsonb_build_object('ok', false, 'error', 'forbidden');
  END IF;
  IF p_decision IS NULL OR p_decision NOT IN ('approve','reject') THEN
    RETURN jsonb_build_object('ok', false, 'error', 'bad_decision');
  END IF;
  IF p_verdict IS NULL OR p_verdict NOT IN ('green','red') THEN
    RETURN jsonb_build_object('ok', false, 'error', 'bad_verdict');
  END IF;

  SELECT * INTO c FROM public.organization_claims WHERE id = p_claim_id FOR UPDATE;
  IF NOT FOUND OR c.status <> 'applied' THEN
    RETURN jsonb_build_object('ok', false, 'error', 'invalid');
  END IF;

  IF p_decision = 'reject' THEN
    UPDATE public.organization_claims
      SET status='rejected', decided_by=auth.uid(), decided_at=now(),
          decision_note=p_note, signal_verdict=p_verdict
      WHERE id = c.id;
    RETURN jsonb_build_object('ok', true, 'decision', 'rejected');
  END IF;

  IF p_level IS NULL OR p_level NOT IN ('full','limited') THEN
    RETURN jsonb_build_object('ok', false, 'error', 'bad_level');
  END IF;

  IF c.applicant_user_id IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'error', 'applicant_gone');
  END IF;

  IF c.applicant_user_id=auth.uid() THEN
    RETURN jsonb_build_object('ok',false,'error','forbidden');
  END IF;
  SELECT o.claim_status INTO org_status
  FROM public.organizations o WHERE o.id = c.organization_id FOR UPDATE;
  IF org_status IS DISTINCT FROM 'unclaimed'
     OR EXISTS(select from public.organization_members where organization_id=c.organization_id and role='owner') THEN
    RETURN jsonb_build_object('ok', false, 'error', 'already_claimed');
  END IF;

  IF p_level='limited' AND EXISTS(select from public.organization_members
      where organization_id=c.organization_id and user_id=c.applicant_user_id) THEN
    RETURN jsonb_build_object('ok',false,'error','already_member');
  END IF;
  INSERT INTO public.organization_snapshots (organization_id, snapshot, reason, created_by)
  SELECT o.id, to_jsonb(o), 'pre_claim', auth.uid()
  FROM public.organizations o WHERE o.id = c.organization_id;

  can_members := (p_level = 'full');
  can_apps := (p_level = 'full');
  can_profile := (p_level = 'full');
  can_posts := (p_level = 'full');
  member_role := CASE WHEN p_level = 'full' THEN 'owner' ELSE 'member' END;

  INSERT INTO public.organization_members (
    organization_id, user_id, role,
    can_edit_profile, can_manage_posts, can_manage_finance,
    can_manage_members, can_manage_applications
  ) VALUES (
    c.organization_id, c.applicant_user_id, member_role,
    can_profile, can_posts, (p_level = 'full'),
    can_members, can_apps
  )
  ON CONFLICT (organization_id, user_id) DO UPDATE SET
    role = member_role,
    can_edit_profile = can_profile,
    can_manage_posts = can_posts,
    can_manage_finance = true,
    can_manage_members = can_members,
    can_manage_applications = can_apps
    WHERE p_level = 'full' AND public.organization_members.role <> 'owner';

  IF NOT FOUND THEN RAISE unique_violation; END IF;
  UPDATE public.organizations SET claim_status='claimed' WHERE id = c.organization_id;

  UPDATE public.organization_claims
    SET status='approved', granted_level=p_level, decided_by=auth.uid(),
        decided_at=now(), decision_note=p_note,
        signal_verdict=p_verdict
    WHERE id = c.id;

  RETURN jsonb_build_object('ok', true, 'decision', 'approved', 'level', p_level);
EXCEPTION
  WHEN unique_violation THEN
    RETURN jsonb_build_object('ok', false, 'error', 'already_claimed');
END;
$function$
;

-- Club accounts: only the owner and delegated finance staff can see the books.
-- Preserve existing write and closed-period checks. Keep authenticated users from
-- inheriting broader rights via the legacy membership-wide SELECT policies.
do $$
declare t text;
begin
 foreach t in array array['finance_periods','finance_categories','finance_projects','finance_transactions','finance_budgets'] loop
   execute format('create policy pl_finance_staff on public.%I as restrictive for all to authenticated
      using (public.can_manage_org_finance(organization_id))
      with check (public.can_manage_org_finance(organization_id))',t);
 end loop;
end; $$;

-- The private receipt bucket uses an organization UUID as the first path segment.
-- Apply the existing finance write scope to reads, including signed-link creation.
alter policy finance_receipts_read on storage.objects to authenticated
 using (case when bucket_id='finance-receipts' and (storage.foldername(name))[1]
   ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
   then public.can_manage_org_finance(((storage.foldername(name))[1])::uuid)
   else false end);

create or replace function public.pl_finance_snapshot(p_org uuid, p_page text)
returns jsonb language sql stable security invoker set search_path = '' as $$
  with periods as (
    select * from public.finance_periods where organization_id = p_org
  ), current_period as (
    select id from periods order by starts_on desc, id limit 1
  )
  select jsonb_build_object(
    'canManage', public.can_manage_org_finance(p_org),
    'periods', coalesce((select jsonb_agg(p order by p.starts_on desc, p.id) from periods p),'[]'),
    'categories', coalesce((select jsonb_agg(c order by c.sort_order,c.id)
      from public.finance_categories c where c.organization_id = p_org),'[]'),
    'projects', coalesce((select jsonb_agg(j order by j.created_at,j.id)
      from public.finance_projects j where j.organization_id = p_org and p_page <> 'budget'),'[]'),
    'txns', coalesce((select jsonb_agg(t) from public.finance_transactions t
      where t.organization_id = p_org and t.period_id = (select id from current_period)
      and p_page in ('ledger','report')),'[]'),
    'budgets', coalesce((select jsonb_agg(b) from public.finance_budgets b
      where b.organization_id = p_org and b.period_id = (select id from current_period)
      and p_page in ('budget','report')),'[]')
  ) where public.can_manage_org_finance(p_org);
$$;

-- Return stamps only for modules visible to this member.
create or replace function public.club_sync_v86(p_org uuid) returns jsonb language sql stable security definer set search_path='' as $$
 select jsonb_build_object(
   'actorId',m.user_id,'memberId',m.id,'role',m.role,'name',o.name,
   'access',jsonb_build_object(
      'profile',public.can_edit_org_profile(p_org),'finance',public.can_manage_org_finance(p_org),
      'recruit',public.can_view_org_applications(p_org),'posts',public.can_manage_org_posts(p_org),
      'people',coalesce(m.role in ('owner','admin') or m.can_manage_members,false)),
   'versions',coalesce((select jsonb_object_agg(area,stamp) from public.club_sync_versions v
     where v.organization_id=p_org and (area<>'finance' or public.can_manage_org_finance(p_org))
       and (area<>'applications' or public.can_view_org_applications(p_org))),'{}'::jsonb))
 from public.organization_members m join public.organizations o on o.id=m.organization_id
 where m.organization_id=p_org and m.user_id=auth.uid() and o.is_approved;
$$;
revoke all on function public.club_sync_v86(uuid) from public,anon;
grant execute on function public.club_sync_v86(uuid) to authenticated;


-- Only the organizer can opt in. Membership and guest reservations remain distinct.
alter table public.events add column guest_booking_open boolean not null default false;
create table public.club_guest_rsvps (
 id uuid primary key default gen_random_uuid(),
 organization_id uuid not null references public.organizations(id) on delete cascade,
 event_id uuid not null references public.events(id) on delete cascade,
 user_id uuid not null references public.profiles(id) on delete cascade,
 attended boolean not null default false,
 pl_revision integer not null default 1,
 created_at timestamptz not null default now(),
 unique(event_id,user_id)
);
create index club_guest_rsvps_by_user on public.club_guest_rsvps(user_id,event_id);
create index club_guest_rsvps_by_org on public.club_guest_rsvps(organization_id);
alter table public.club_guest_rsvps enable row level security;
revoke all on public.club_guest_rsvps from public, anon, authenticated;
grant select on public.club_guest_rsvps to authenticated;
create policy pl_guest_own_reservations on public.club_guest_rsvps for select to authenticated using(user_id=(select auth.uid()));
create trigger pl_revision before update or insert on public.club_guest_rsvps
 for each row execute function public.pl_next_revision();
create trigger pl_notify after insert or update or delete on public.club_guest_rsvps
 for each row execute function public.pl_touch_club('events');

-- A guest who later joins must not acquire a second seat through an existing member link.
-- Serialize only concurrent writes for one participant at one event.
create function public.pl_single_event_seat_v87() returns trigger language plpgsql
 security definer set search_path='' as $$
begin
 perform pg_advisory_xact_lock(hashtextextended(new.event_id::text || '/' || new.user_id::text,0));
 if (tg_table_name='club_event_rsvps' and exists(
     select from public.club_guest_rsvps where event_id=new.event_id and user_id=new.user_id))
    or (tg_table_name='club_guest_rsvps' and exists(
     select from public.club_event_rsvps where event_id=new.event_id and user_id=new.user_id)) then
   raise exception 'event_already_reserved' using errcode='23505';
 end if;
 return new;
end;
$$;
revoke all on function public.pl_single_event_seat_v87() from public,anon,authenticated;
create trigger pl_one_seat before insert on public.club_event_rsvps
 for each row execute function public.pl_single_event_seat_v87();
create trigger pl_one_seat before insert on public.club_guest_rsvps
 for each row execute function public.pl_single_event_seat_v87();

-- Match student signup using the authenticated, confirmed university email only.
create function public.pl_guest_student_v87() returns boolean language sql stable
 security definer set search_path='' as $$
 select exists(
  select from auth.users u join public.profiles p on p.id=u.id
  where u.id=auth.uid() and u.email_confirmed_at is not null
    and lower(split_part(u.email,'@',2)) similar to '(%[.]ac[.]jp|%[.]waseda[.]jp|waseda[.]jp|keio[.]jp|%[.]keio[.]jp)'
    and coalesce(p.role,'') not in ('company','corporate','admin')
    and coalesce(nullif(btrim(p.full_name),''),nullif(btrim(p.display_name),'')) is not null
 );
$$;
revoke all on function public.pl_guest_student_v87() from public,anon,authenticated;

-- Anonymous readers receive only the public event. An existing guest can cancel
-- from the original link even if the organizer has stopped accepting new guests.
create function public.pl_guest_event_v87(p_event uuid) returns jsonb
 language sql stable security definer set search_path='' as $$
 select jsonb_build_object(
  'id',e.id,'organization_id',e.organization_id,'organization',o.name,
  'title',e.title,'description',e.description,'location',e.location,
  'event_date',e.event_date,'pl_revision',e.pl_revision,
  'open',e.guest_booking_open and o.is_approved and o.claim_status is distinct from 'frozen',
  'started',e.event_date<=now(),'signed_in',auth.uid() is not null,
  'member',public.is_org_member(e.organization_id),
  'eligible',public.pl_guest_student_v87(),
  'booking',case when b.id is not null then jsonb_build_object(
    'id',b.id,'attended',b.attended,'pl_revision',b.pl_revision) end)
 from public.events e join public.organizations o on o.id=e.organization_id
 left join public.club_guest_rsvps b on b.event_id=e.id and b.user_id=auth.uid()
 where e.id=p_event and (b.id is not null or
  (o.is_approved and o.claim_status is distinct from 'frozen' and
   (e.guest_booking_open or public.is_org_member(e.organization_id))));
$$;
revoke all on function public.pl_guest_event_v87(uuid) from public;
grant execute on function public.pl_guest_event_v87(uuid) to anon,authenticated;

-- A single read for the organizer. Never grant direct access to other profiles.
create function public.pl_event_roster_v87(p_event uuid, p_all boolean)
 returns jsonb language sql stable security definer set search_path='' as $$
 select coalesce(jsonb_agg(jsonb_build_object(
   'id',r.id,'mine',r.user_id=auth.uid(),'attended',r.attended,
   'pl_revision',r.pl_revision,'guest',r.guest,
   'name',coalesce(nullif(btrim(p.full_name),''),nullif(btrim(p.display_name),''),'氏名未登録')
  ) order by r.created_at,r.id),'[]'::jsonb)
 from (
   select id,event_id,organization_id,user_id,attended,pl_revision,created_at,false as guest
    from public.club_event_rsvps where event_id=p_event
   union all
   select id,event_id,organization_id,user_id,attended,pl_revision,created_at,true as guest
    from public.club_guest_rsvps where event_id=p_event
 ) r
 join public.profiles p on p.id=r.user_id
 where (r.user_id=auth.uid() or (p_all and public.can_manage_org_posts(r.organization_id)));
$$;
revoke all on function public.pl_event_roster_v87(uuid,boolean) from public,anon;
grant execute on function public.pl_event_roster_v87(uuid,boolean) to authenticated;

-- All guest writes are bound to auth.uid() or the event organizer. Compare event
-- revision on reservation and booking revision on cancellation / attendance.
create function public.pl_guest_change_v87(p_event uuid,p_action text,p_revision integer,p_booking uuid)
 returns boolean language plpgsql security definer set search_path='' as $$
declare
 e public.events%rowtype;
 actor uuid:=auth.uid();
begin
 if actor is null then return false; end if;
 select * into e from public.events where id=p_event for share;
 if not found then return false; end if;
 if p_action='reserve' then
   if p_booking is not null or e.pl_revision is distinct from p_revision or not e.guest_booking_open
    or not public.pl_guest_student_v87() or public.is_org_member(e.organization_id)
    or not exists(select from public.organizations o where o.id=e.organization_id
       and o.is_approved and o.claim_status is distinct from 'frozen')
    or e.event_date<=clock_timestamp() then return false; end if;
   insert into public.club_guest_rsvps(organization_id,event_id,user_id)
     values(e.organization_id,e.id,actor) on conflict(event_id,user_id) do nothing;
 elsif p_action='cancel' then
   delete from public.club_guest_rsvps where event_id=e.id and id=p_booking
     and user_id=actor and not attended and pl_revision=p_revision and e.event_date>clock_timestamp();
 elsif p_action in ('check','uncheck') and public.can_manage_org_posts(e.organization_id) then
   update public.club_guest_rsvps set attended=(p_action='check') where event_id=e.id
     and organization_id=e.organization_id and id=p_booking and pl_revision=p_revision;
 else return false;
 end if;
 return found;
end;
$$;
revoke all on function public.pl_guest_change_v87(uuid,text,integer,uuid) from public,anon;
grant execute on function public.pl_guest_change_v87(uuid,text,integer,uuid) to authenticated;

-- Messages and formal entries share the pre-existing unique (user, club) thread.
-- Neither operation should overwrite an applicant's selection history.
create function public.club_entry_state_v87(p_org uuid)
returns text language sql security definer stable set search_path='' as $$
  select case when o.claim_status='frozen' then 'frozen'
              when o.claim_status='claimed' and o.is_approved and exists(
                select from public.organization_members m where m.organization_id=o.id
                  and (m.role in ('owner','admin') or m.can_manage_applications)
              ) then 'claimed' else 'unclaimed' end
    from public.organizations o where o.id=p_org;
$$;
revoke all on function public.club_entry_state_v87(uuid) from public;
grant execute on function public.club_entry_state_v87(uuid) to anon,authenticated;

create function public.club_entry_v87(p_org uuid,p_mode text,p_note text default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  actor uuid:=auth.uid();
  item public.applications%rowtype;
  applied boolean:=false;
begin
  if p_mode is null or p_mode not in ('message','apply') then raise exception 'invalid_action'; end if;
  if actor is null or not exists(select from auth.users where id=actor and email_confirmed_at is not null) then
     raise exception 'confirmation_required' using errcode='42501';
  end if;
  perform 1 from public.organizations where id=p_org for share;
  if public.club_entry_state_v87(p_org) is distinct from 'claimed' then
    raise exception 'not_accepting' using errcode='42501';
  end if;
  insert into public.applications(user_id,organization_id,status,current_step,source,applicant_message,is_chat_only)
    values(actor,p_org,'active',case when p_mode='apply' then '新規応募' else 'メッセージ' end,
      'ProofLoop',case when p_mode='apply' then nullif(btrim(p_note),'') end,p_mode='message')
    on conflict (user_id,organization_id) where user_id is not null do nothing
    returning * into item;
  if found then
    applied:=p_mode='apply';
  else
    select * into strict item from public.applications where user_id=actor and organization_id=p_org for update;
    if item.is_chat_only and p_mode='apply' then
      update public.applications set is_chat_only=false,status='active',current_step='新規応募',
          applicant_message=nullif(btrim(p_note),''),source='ProofLoop',created_at=now(),updated_at=now()
        where id=item.id and user_id=actor and organization_id=p_org returning * into item;
      applied:=true;
    end if;
  end if;
  return jsonb_build_object('newEntry',applied,'application',jsonb_build_object('id',item.id,
    'user_id',actor,'organization_id',p_org,'status',item.status,'current_step',item.current_step,
    'is_chat_only',item.is_chat_only,'applicant_message',item.applicant_message,'created_at',item.created_at));
end;
$$;
revoke all on function public.club_entry_v87(uuid,text,text) from public,anon;
grant execute on function public.club_entry_v87(uuid,text,text) to authenticated;

-- New requests must be routable even if the visitor has a cached organization page.
create policy pl_entry_open_v87 on public.applications as restrictive for insert to authenticated
  with check (user_id is null or (user_id=auth.uid() and public.club_entry_state_v87(organization_id)='claimed'));

-- Resolve an existing application contact under the same conditions used for the new-entry notification.
create function public.club_entry_contact_v87(p_application uuid)
returns uuid language sql security definer stable set search_path='' as $$
 select m.user_id from public.applications a join public.organization_members m on m.organization_id=a.organization_id
 join public.profiles p on p.id=m.user_id
 where a.id=p_application and a.user_id=auth.uid() and a.is_chat_only=false and a.source='ProofLoop'
   and a.created_at>now()-interval '15 minutes' and a.status='active'
   and public.club_entry_state_v87(a.organization_id)='claimed'
   and (m.role in ('owner','admin') or m.can_manage_applications)
   and nullif(btrim(p.contact_email),'') is not null
 order by case m.role when 'owner' then 0 when 'admin' then 1 else 2 end,m.created_at,m.id limit 1;
$$;
revoke all on function public.club_entry_contact_v87(uuid) from public,anon;
grant execute on function public.club_entry_contact_v87(uuid) to authenticated;

-- Mirror the pending-state UI even if the same form is open on two devices.
create unique index pl_one_pending_existing_v87 on public.organization_admin_requests (user_id,organization_id)
 where status='pending' and organization_id is not null;
create unique index pl_one_pending_new_v87 on public.organization_admin_requests
 (user_id,lower(btrim(new_org_university)),lower(btrim(new_org_name)))
 where status='pending' and organization_id is null;
