-- The database arbitrates conflicting submissions from different browsers.
create extension if not exists btree_gist with schema extensions;
create table public.club_interviews(
 id uuid primary key default gen_random_uuid(),
 organization_id uuid not null references public.organizations(id) on delete cascade,
 application_id uuid not null references public.applications(id) on delete cascade,
 interviewer_id uuid not null,
 starts_at timestamptz not null,
 ends_at timestamptz not null,
 venue text not null check (length(btrim(venue)) between 1 and 500 and venue ~ '[^[:space:]　]'),
 foreign key (organization_id,interviewer_id)
   references public.organization_members(organization_id,user_id) on delete cascade,
 check(ends_at>starts_at and ends_at<=starts_at+interval '4 hours'),
 exclude using gist (organization_id with =, interviewer_id with =, tstzrange(starts_at,ends_at,'[)') with &&),
 exclude using gist (application_id with =, tstzrange(starts_at,ends_at,'[)') with &&),
 exclude using gist (organization_id with =, (lower(regexp_replace(venue,'[[:space:]　]+','','g'))) with =,
   tstzrange(starts_at,ends_at,'[)') with &&)
);
alter table public.club_interviews enable row level security;
revoke all on public.club_interviews from public,anon,authenticated;
grant select,delete,insert(organization_id,application_id,interviewer_id,venue,starts_at,ends_at)
 on public.club_interviews to authenticated;

create policy interviews_staff on public.club_interviews for all to authenticated
 using (public.can_view_org_applications(organization_id) and exists (
   select 1 from public.organizations o where o.id=club_interviews.organization_id
   and o.is_approved and o.claim_status<>'frozen'))
 with check (
   starts_at>now() and public.can_view_org_applications(organization_id)
   and exists(select 1 from public.applications a join public.organizations o on o.id=a.organization_id
     where a.id=club_interviews.application_id and a.organization_id=club_interviews.organization_id
       and a.is_chat_only is not true and a.status not in ('rejected','accepted')
       and o.is_approved and o.claim_status<>'frozen')
   and exists(select 1 from public.organization_members m
     where m.organization_id=club_interviews.organization_id and m.user_id=club_interviews.interviewer_id
       and (m.role in ('owner','admin') or m.can_manage_applications))
 );
create trigger pl_notify after insert or delete on public.club_interviews
 for each row execute function public.pl_touch_club('applications');

-- Only an applicant may see these fields for their own application.
create function public.my_interviews_v89(p_application uuid)
returns table (starts_at timestamptz,ends_at timestamptz,venue text)
language sql stable security definer set search_path='' as $$
 select i.starts_at,i.ends_at,i.venue from public.club_interviews i
 join public.applications a on a.id=i.application_id and a.organization_id=i.organization_id
 join public.organizations o on o.id=i.organization_id
 where a.id=p_application and a.user_id=auth.uid() and a.is_chat_only is not true
   and o.is_approved and o.claim_status<>'frozen' and i.ends_at>now()
 order by i.starts_at;
$$;
revoke all on function public.my_interviews_v89(uuid) from public,anon;
grant execute on function public.my_interviews_v89(uuid) to authenticated;
