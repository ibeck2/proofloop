-- A vacant slot has no application. An unstaffed booking is never offered.
alter table public.club_interviews
 alter column application_id drop not null,
 alter column interviewer_id drop not null,
 add column self_service boolean not null default false;
create trigger ops_sync after update on public.club_interviews
 for each row execute function public.pl_touch_club('applications');

create function public.ops_staff(o uuid, a timestamptz, b timestamptz, skip_user uuid default null)
returns uuid language sql security definer set search_path='' as $$
 select m.user_id from public.organization_members m
 where m.organization_id=o and m.user_id is distinct from skip_user
 and (m.role in ('owner','admin') or m.can_manage_applications)
 and not exists(select from public.club_interviews i where i.organization_id=o
   and i.interviewer_id=m.user_id and i.starts_at<b and i.ends_at>a)
 order by (select count(*) from public.club_interviews i where i.organization_id=o
   and i.interviewer_id=m.user_id and i.ends_at>now()), m.can_manage_applications desc nulls last,m.user_id
 limit 1 for share of m
$$;
create function public.ops_handoff() returns trigger language plpgsql security definer set search_path='' as $$
declare item record;
begin
 if tg_op='UPDATE' and (new.role in ('owner','admin') or new.can_manage_applications) then return new; end if;
 for item in select * from public.club_interviews where organization_id=old.organization_id
    and interviewer_id=old.user_id order by starts_at for update loop
   begin
    update public.club_interviews set interviewer_id=case when item.ends_at>now() then
      public.ops_staff(item.organization_id,item.starts_at,item.ends_at,old.user_id) end where id=item.id;
   exception when exclusion_violation then
    update public.club_interviews set interviewer_id=null where id=item.id;
   end;
 end loop;
 if tg_op='DELETE' then return old; end if;
 return new;
end $$;
create trigger ops_transfer before delete or update of role,can_manage_applications on public.organization_members
 for each row execute function public.ops_handoff();

create function public.ops_invitation() returns trigger language plpgsql security definer set search_path='' as $$
declare i public.club_interviews; msg text; sender uuid;
begin
 if tg_op='UPDATE' and new.application_id is not distinct from old.application_id then return new; end if;
 if tg_op='DELETE' or new.application_id is null then i:=old; msg:='面接の取消';
 else i:=new; msg:='面接のご案内'; end if;
 if i.application_id is not null and exists(select from public.applications where id=i.application_id and user_id is not null)
 then
   sender:=case when public.can_view_org_applications(i.organization_id) then auth.uid() else i.interviewer_id end;
   if sender is not null then
     insert into public.application_messages(application_id,sender_id,is_from_club,content)
     values(i.application_id,sender,true,msg||'（日本時間）'||to_char(i.starts_at at time zone 'Asia/Tokyo','YYYY/MM/DD HH24:MI')
       ||' 〜 '||to_char(i.ends_at at time zone 'Asia/Tokyo','MM/DD HH24:MI')||'　'||i.venue);
   end if;
 end if;
 return null;
end $$;
create trigger ops_invite after insert or delete or update of application_id on public.club_interviews
 for each row execute function public.ops_invitation();
revoke execute on function public.ops_staff(uuid,timestamptz,timestamptz,uuid), public.ops_invitation(), public.ops_handoff() from public,anon,authenticated;

create table public.club_notices90(
 id uuid primary key default gen_random_uuid(), organization_id uuid not null references public.organizations on delete cascade,
 author uuid not null, recipient uuid not null, body text not null check(length(btrim(body)) between 1 and 1000),
 poll uuid references public.schedule_polls on delete cascade, seen timestamptz, sent timestamptz not null default now()
);
create index on public.club_notices90(organization_id,recipient,sent);
create unique index notice_daily on public.club_notices90(poll,recipient,((sent at time zone 'Asia/Tokyo')::date));
create table public.club_expenses90(
 id uuid primary key default gen_random_uuid(), organization_id uuid not null references public.organizations on delete cascade,
 claimant uuid not null, body text not null check(length(btrim(body)) between 1 and 300),
 amount int not null check(amount>0), state text not null default 'pending' check(state in ('pending','approved','returned','paid')),
 reviewed_by uuid, paid_by uuid, txn uuid unique references public.finance_transactions,
 created_at timestamptz default now(), reviewed_at timestamptz, paid_at timestamptz
);
create table public.club_results90(
 app uuid references public.applications on delete cascade, result text not null, sent timestamptz default now(),primary key(app,result)
);
alter table public.club_notices90 enable row level security;
alter table public.club_expenses90 enable row level security;
alter table public.club_results90 enable row level security;
revoke all on public.club_expenses90,public.club_notices90,public.club_results90 from public,anon,authenticated;

create function public.club_ops_v90(org uuid,op text,x jsonb default '{}') returns jsonb
language plpgsql security definer set search_path='' as $$
declare
 u uuid:=auth.uid(); k uuid:=(x->>'id')::uuid; t uuid; staff uuid; n int;
 boss boolean; finance boolean; recruiter boolean;
 a public.applications; i public.club_interviews; c public.club_expenses90; p public.schedule_polls;
 d date:=(now() at time zone 'Asia/Tokyo')::date; start_time timestamptz; end_time timestamptz;
begin
 if u is null then raise insufficient_privilege; end if;
 if op in ('slots','book','cancel','result') then
   select * into a from public.applications where id=(x->>'app')::uuid
    and is_chat_only is not true and user_id is not null and (user_id=u or (op='result' and public.can_view_org_applications(organization_id))) for update;
   if not found then raise insufficient_privilege; end if;
   org:=a.organization_id;
 end if;
 if not exists(select from public.organizations where id=org and is_approved and claim_status<>'frozen') then raise insufficient_privilege; end if;
 if op in ('slots','book','cancel') then
   if op='slots' then
     return coalesce((select jsonb_agg(jsonb_build_object('id',h.id,'starts_at',h.starts_at,'ends_at',h.ends_at,
      'mine',h.application_id is not null) order by h.starts_at)
      from public.club_interviews h where h.organization_id=org and h.self_service and h.starts_at>now()
      and (h.application_id=a.id or (h.application_id is null and h.interviewer_id is not null and a.status='active'
       and not exists(select from public.club_interviews where application_id=a.id and ends_at>now())))),'[]');
   end if;
   select * into i from public.club_interviews where id=k and organization_id=org and self_service and starts_at>now() for update;
   if not found then raise exception 'unavailable'; end if;
   if op='cancel' and i.application_id=a.id then
     update public.club_interviews set application_id=null where id=k;
   elsif op='book' and i.application_id is null and i.interviewer_id is not null and a.status='active'
     and not exists(select from public.club_interviews where application_id=a.id and ends_at>now()) then
     update public.club_interviews set application_id=a.id where id=k;
   else raise exception 'unavailable'; end if;
   return 'true';
 end if;
 select role in ('owner','admin') into boss from public.organization_members where organization_id=org and user_id=u for share;
 if not found then raise insufficient_privilege; end if;
 finance:=public.can_manage_org_finance(org);
 recruiter:=public.can_view_org_applications(org);
 if op='offer' and recruiter then
   start_time:=(x->>'start')::timestamptz;end_time:=(x->>'end')::timestamptz;
   if start_time<=now() or end_time<=start_time then raise exception 'invalid time'; end if;
   staff:=public.ops_staff(org,start_time,end_time);
   if staff is null then raise exception 'no staff'; end if;
   insert into public.club_interviews(organization_id,interviewer_id,starts_at,ends_at,venue,self_service)
    values(org,staff,start_time,end_time,btrim(x->>'venue'),true) returning id into k;
   return to_jsonb(k);
 elsif op='assign' and recruiter then
   select user_id into staff from public.organization_members where organization_id=org and user_id=(x->>'staff')::uuid
     and (role in ('owner','admin') or can_manage_applications) for share;
   if staff is null then raise insufficient_privilege; end if;
   update public.club_interviews set interviewer_id=staff where id=k and organization_id=org and ends_at>now();
   if not found then raise exception 'unavailable'; end if;
 elsif op='result' and recruiter and a.status in ('accepted','rejected') and a.status=x->>'result' then
   insert into public.club_results90(app,result) values(a.id,a.status);
   insert into public.application_messages(application_id,sender_id,is_from_club,content) values
     (a.id,u,true,case when a.status='accepted' then '選考結果は合格です。入会手続きについては団体からの案内をご確認ください。'
     else '選考の結果、今回は入会をお見送りすることとなりました。ご応募ありがとうございました。' end);
 elsif op='remind' then
   select * into p from public.schedule_polls where id=k and organization_id=org for update;
   if not found or not (boss or p.created_by is not distinct from u)
    or exists(select from public.schedule_poll_candidates where poll_id=k and is_decided) then raise insufficient_privilege; end if;
   insert into public.club_notices90(organization_id,author,recipient,body,poll)
    select org,u,m.user_id,'日程調整の未回答候補があります　'||left(p.title,300),k
    from public.organization_members m where m.organization_id=org and m.user_id<>u and exists(
     select from public.schedule_poll_candidates h where h.poll_id=k and not exists(
      select from public.schedule_poll_responses r where r.candidate_id=h.id and r.user_id=m.user_id))
    on conflict do nothing;
   get diagnostics n=row_count;return to_jsonb(n);
 elsif op='post' and (boss or public.can_manage_org_posts(org)) then
   insert into public.club_notices90(organization_id,author,recipient,body)
    select org,u,user_id,btrim(x->>'body') from public.organization_members where organization_id=org and user_id<>u;
   if not found then raise exception 'no recipients'; end if;
 elsif op='ack' then
   update public.club_notices90 set seen=now() where id=k and organization_id=org and recipient=u and seen is null;
   if not found then raise insufficient_privilege; end if;
 elsif op='claim' then
   insert into public.club_expenses90(organization_id,claimant,body,amount)
    values(org,u,btrim(x->>'body'),(x->>'amount')::int) returning id into k;
   return to_jsonb(k);
 elsif op in ('approve','return','pay') and finance then
   select * into c from public.club_expenses90 where organization_id=org and id=k and claimant<>u for update;
   if not found then raise insufficient_privilege; end if;
   if op in ('approve','return') and c.state='pending' then
     update public.club_expenses90 set reviewed_at=now(),reviewed_by=u,state=case when op='approve' then 'approved' else 'returned' end where id=k;
   elsif op='pay' and c.state='approved' then
     select id into t from public.finance_periods where organization_id=org and d between starts_on and ends_on and not is_closed
       order by starts_on desc,id limit 1 for update;
     if t is null or not exists(select from public.finance_categories where organization_id=org and id=(x->>'category')::uuid and kind='expense') then raise exception 'period or category'; end if;
     insert into public.finance_transactions(organization_id,period_id,occurred_on,kind,category_id,amount,memo,created_by)
      values(org,t,d,'expense',(x->>'category')::uuid,c.amount,'立替精算　'||c.body,u) returning id into t;
     update public.club_expenses90 set paid_at=now(),paid_by=u,state='paid',txn=t where id=k;
   else raise exception 'invalid state'; end if;
 elsif op='board' then
   return jsonb_build_object('post',boss or public.can_manage_org_posts(org),'finance',finance,
    'inbox',coalesce((select jsonb_agg(h order by h.sent desc) from public.club_notices90 h where h.organization_id=org and recipient=u),'[]'),
    'sent',coalesce((select jsonb_agg(jsonb_build_object('id',h.id,'body',h.body,'seen',h.seen,'name',coalesce(f.full_name,f.display_name,left(h.recipient::text,6))) order by h.sent desc)
      from public.club_notices90 h left join public.profiles f on f.id=h.recipient where h.organization_id=org and h.author=u),'[]'),
    'claims',coalesce((select jsonb_agg(jsonb_build_object('id',e.id,'body',e.body,'amount',e.amount,'state',e.state,'mine',e.claimant=u,'name',coalesce(f.full_name,f.display_name,left(e.claimant::text,6))) order by e.created_at desc)
      from public.club_expenses90 e left join public.profiles f on f.id=e.claimant where e.organization_id=org and (finance or e.claimant=u)),'[]'),
    'categories',coalesce((select jsonb_agg(jsonb_build_object('id',g.id,'name',g.name)) from public.finance_categories g where finance and g.organization_id=org and g.kind='expense'),'[]'));
 else raise insufficient_privilege; end if;
 return 'true';
end $$;
revoke all on function public.club_ops_v90(uuid,text,jsonb) from public,anon;
grant execute on function public.club_ops_v90(uuid,text,jsonb) to authenticated;
