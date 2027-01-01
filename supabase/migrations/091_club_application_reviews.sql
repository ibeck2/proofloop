-- An internal decision never updates the applicant-facing applications row.
create table public.club_application_reviews (
  application_id uuid primary key references public.applications(id) on delete cascade,
  lane text check (length(lane) between 1 and 512),
  memo text not null default '' check (length(memo) <= 4000),
  revision integer not null default 1 check (revision > 0)
);
alter table public.club_application_reviews enable row level security;
revoke all on public.club_application_reviews from public, anon, authenticated;
grant select, insert on public.club_application_reviews to authenticated;
grant update (lane, memo, revision) on public.club_application_reviews to authenticated;

create policy review_staff on public.club_application_reviews for all to authenticated
using (
  exists (
    select 1 from public.applications a
    where a.id = application_id and a.is_chat_only is not true
      and a.user_id is distinct from (select auth.uid())
      and public.can_view_org_applications(a.organization_id)
  )
);
notify pgrst, 'reload schema';
