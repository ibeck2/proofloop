create function public.pl_invite_allowed(p_org uuid,p_sender uuid,p_role text,p_privileged boolean,p_finance boolean)
returns boolean language sql stable security definer set search_path='' as $$
 select exists (select from public.organization_members m join public.organizations o on m.organization_id=o.id
  where m.organization_id=p_org and m.user_id=p_sender and o.is_approved
   and (auth.uid()=p_sender or public.is_org_member(p_org))
   and (m.role='owner' or (p_role='member' and
      ((m.role='admin' and (not p_finance or m.can_manage_finance)) or
       (m.can_manage_members and not p_privileged and not p_finance)))));
$$;
revoke all on function public.pl_invite_allowed(uuid,uuid,text,boolean,boolean) from public,anon;
grant execute on function public.pl_invite_allowed(uuid,uuid,text,boolean,boolean) to authenticated;

create policy pl_invites_for_coordinators on public.organization_invitations for all to authenticated
 using (invited_by=auth.uid() and public.pl_invite_allowed(organization_id,auth.uid(),'member',false,false))
 with check (invited_by=auth.uid() and public.pl_invite_allowed(organization_id,auth.uid(),'member',false,false));
create policy pl_invite_consent on public.organization_invitations as restrictive for insert to authenticated
 with check (invited_by=auth.uid() and role is not null and email=lower(btrim(email))
 and public.pl_invite_allowed(organization_id,auth.uid(),role,
  can_manage_applications or can_manage_members or can_edit_profile or can_manage_posts,can_manage_finance));
-- Amendments must use a fresh invite link. A coordinator may only cancel their own basic invites.
create policy pl_invite_replace on public.organization_invitations as restrictive for update to authenticated using(false);
create policy pl_invite_cancel on public.organization_invitations as restrictive for delete to authenticated
 using (public.pl_invite_allowed(organization_id,auth.uid(),role,
  can_manage_applications or can_manage_members or can_edit_profile or can_manage_posts,can_manage_finance));
-- Leave the legacy owner/admin-only table and its role constraint intact.
-- One table for all new links keeps duplicate checks atomic across roles.
create table public.club_invitations(
 id uuid primary key default gen_random_uuid(),
 organization_id uuid not null references public.organizations(id) on delete cascade,
 email text not null,
 role text not null default 'member' check(role in ('owner','admin','member')),
 token uuid not null unique default gen_random_uuid(),
 invited_by uuid not null references public.profiles(id) on delete cascade,
 created_at timestamptz not null default now(),
 can_edit_profile boolean not null default false, can_manage_posts boolean not null default false,
 can_manage_members boolean not null default false, can_manage_applications boolean not null default false,
 can_manage_finance boolean not null default false,
 unique(organization_id,email)
);
alter table public.club_invitations enable row level security;
revoke all on public.club_invitations from public,anon,authenticated;
grant select,delete,insert(organization_id,email,role,invited_by,can_edit_profile,can_manage_posts,can_manage_members,can_manage_applications,can_manage_finance) on public.club_invitations to authenticated;
create policy pl_manager_invites on public.club_invitations for all to authenticated
 using (organization_id in (select public.get_user_admin_organization_ids(auth.uid())))
 with check (organization_id in (select public.get_user_admin_organization_ids(auth.uid())));
create trigger pl_notify after insert or update or delete on public.club_invitations
 for each row execute function public.pl_touch_club('members');
create policy pl_invites_for_coordinators on public.club_invitations for all to authenticated
 using (invited_by=auth.uid() and public.pl_invite_allowed(organization_id,auth.uid(),'member',false,false))
 with check (invited_by=auth.uid() and public.pl_invite_allowed(organization_id,auth.uid(),'member',false,false));
create policy pl_invite_consent on public.club_invitations as restrictive for insert to authenticated
 with check (invited_by=auth.uid() and role is not null and email=lower(btrim(email))
 and public.pl_invite_allowed(organization_id,auth.uid(),role,
  can_manage_applications or can_manage_members or can_edit_profile or can_manage_posts,can_manage_finance));
-- Amendments must use a fresh invite link. A coordinator may only cancel their own basic invites.
create policy pl_invite_replace on public.club_invitations as restrictive for update to authenticated using(false);
create policy pl_invite_cancel on public.club_invitations as restrictive for delete to authenticated
 using (public.pl_invite_allowed(organization_id,auth.uid(),role,
  can_manage_applications or can_manage_members or can_edit_profile or can_manage_posts,can_manage_finance));
create policy pl_members_require_acceptance on public.organization_members as restrictive for insert to authenticated with check(false);

create function public.pl_guard_members() returns trigger language plpgsql security invoker set search_path='' as $$
declare me public.organization_members%rowtype;
begin
 if current_user not in ('authenticated','anon') then
  if tg_op='DELETE' then return old; end if;
  return new;
 end if;
 select * into me from public.organization_members where user_id=auth.uid() and organization_id=old.organization_id;
 if tg_op='DELETE' then
   if (old.user_id=auth.uid() and old.role<>'owner') or
     (me.role='owner' and old.user_id<>auth.uid()) then return old; end if;
 elsif new.id=old.id and new.organization_id=old.organization_id and new.user_id=old.user_id and new.role is not null then
   if old.user_id=auth.uid() then
     if (to_jsonb(old)-'title'-'pl_revision')=(to_jsonb(new)-'title'-'pl_revision') then return new; end if;
   elsif me.role='owner' or (me.role='admin' and old.role='member' and new.role='member'
       and (me.can_manage_finance or new.can_manage_finance is not distinct from old.can_manage_finance)) then
     return new;
   end if;
 end if;
 raise exception '団体の権限を変更できません' using errcode='42501';
end; $$;
create trigger pl_guard_members before update or delete on public.organization_members
 for each row execute function public.pl_guard_members();

create or replace function public.accept_organization_invitation(p_token uuid)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
 inv public.club_invitations%rowtype;
 legacy boolean:=false;
 sender public.organization_members%rowtype;
 actor uuid := auth.uid();
 added boolean;
begin
 if actor is null then return jsonb_build_object('ok',false,'error','not_authenticated'); end if;
 select * into inv from public.club_invitations where token=p_token for update;
 if not found then
   legacy:=true;
   select id,organization_id,email,role,token,invited_by,created_at,can_edit_profile,can_manage_posts,
    can_manage_members,can_manage_applications,can_manage_finance
    into inv from public.organization_invitations where token=p_token for update;
 end if;
 if not found then return jsonb_build_object('ok',false,'error','not_found'); end if;
 if not exists (select from auth.users where id=actor and lower(btrim(email))=lower(btrim(inv.email)) and email_confirmed_at is not null) then
   return jsonb_build_object('ok',false,'error','email_mismatch');
 end if;
 select * into sender from public.organization_members where organization_id=inv.organization_id and user_id=inv.invited_by for share;
 if not found or not exists (select from public.organizations where id=inv.organization_id and is_approved)
    or not coalesce(sender.role='owner' or (inv.role='member' and (
       (sender.role='admin' and (not coalesce(inv.can_manage_finance,false) or sender.can_manage_finance)) or
       (sender.can_manage_members and not coalesce(inv.can_manage_applications or inv.can_manage_members
        or inv.can_edit_profile or inv.can_manage_posts or inv.can_manage_finance,false)))),false)
 then return jsonb_build_object('ok',false,'error','not_found'); end if;
 insert into public.organization_members(organization_id,user_id,role,can_edit_profile,can_manage_posts,
    can_manage_members,can_manage_applications,can_manage_finance)
 values(inv.organization_id,actor,coalesce(inv.role,'member'),coalesce(inv.can_edit_profile,false),coalesce(inv.can_manage_posts,false),
        coalesce(inv.can_manage_members,false),coalesce(inv.can_manage_applications,false),coalesce(inv.can_manage_finance,false))
 on conflict (organization_id,user_id) do nothing;
 added:=found;
 if legacy then delete from public.organization_invitations where id=inv.id;
 else delete from public.club_invitations where id=inv.id; end if;
 return jsonb_build_object('ok',true,'already_member',not added,'organization_id',inv.organization_id);
end; $$;
revoke all on function public.accept_organization_invitation(uuid) from public,anon;
grant execute on function public.accept_organization_invitation(uuid) to authenticated;

-- The verified recipient can find an outstanding invitation even if email delivery fails.
create function public.my_club_invites_v86() returns table (token uuid, club_name text, club_role text)
language sql stable security definer set search_path='' as $$
 select i.token, o.name, i.role
 from auth.users u join public.club_invitations i on i.email=lower(btrim(u.email))
 join public.organizations o on o.id=i.organization_id and o.is_approved
 join public.organization_members m on m.organization_id=i.organization_id and m.user_id=i.invited_by
 where u.id=auth.uid() and u.email_confirmed_at is not null
 and (m.role='owner' or (i.role='member' and (
  (m.role='admin' and (not coalesce(i.can_manage_finance,false) or m.can_manage_finance)) or
  (m.can_manage_members and not coalesce(i.can_manage_members or i.can_manage_finance or i.can_manage_posts
   or i.can_manage_applications or i.can_edit_profile,false)))))
 order by i.created_at desc;
$$;
revoke all on function public.my_club_invites_v86() from public,anon;
grant execute on function public.my_club_invites_v86() to authenticated;
-- Finance: grants and row visibility stay with the caller's existing membership / RLS.
-- One consistent snapshot, avoiding both the REST row cap and mixed-version totals.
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
  ) where public.is_org_member(p_org);
$$;

-- Only dirty budget rows are sent. Every changed row must still match its original
-- identity and revision. A conflict rolls back all rows from this save.
create or replace function public.pl_finance_save_budgets(p_org uuid, p_period uuid, p_rows jsonb)
returns void language plpgsql security invoker set search_path = '' as $$
declare
  r record;
  category_kind text;
begin
  if public.can_manage_org_finance(p_org) is not true then
    raise insufficient_privilege;
  end if;
  perform 1 from public.finance_periods
    where id = p_period and organization_id = p_org and not is_closed for share;
  if not found then raise exception 'finance_conflict'; end if;
  for r in select * from jsonb_to_recordset(p_rows)
    as rows(id uuid, revision integer, category_id uuid, amount integer) order by category_id
  loop
    select kind into category_kind from public.finance_categories
      where id = r.category_id and organization_id = p_org and not is_archived for share;
    if not found or r.amount is null or r.amount < 0 then raise exception 'finance_conflict'; end if;
    if r.id is null and r.revision is null then
      insert into public.finance_budgets(organization_id,period_id,category_id,kind,planned_amount)
        values(p_org,p_period,r.category_id,category_kind,r.amount)
        on conflict (period_id, category_id) do nothing;
    else
      update public.finance_budgets set planned_amount = r.amount
        where id = r.id and organization_id = p_org and period_id = p_period
        and category_id = r.category_id and pl_revision = r.revision;
    end if;
    if not found then raise exception 'finance_conflict'; end if;
  end loop;
end;
$$;

-- Parent entry, fee, and attachment reference are committed together. A period
-- lock serializes receipt-number allocation for concurrent new entries.
create or replace function public.pl_finance_write_transaction(
  p_org uuid, p_period uuid, p_id uuid, p_action text, p_revision integer,
  p_fee_id uuid, p_fee_revision integer, p_values jsonb
) returns void language plpgsql security invoker set search_path = '' as $$
declare
  prev public.finance_transactions%rowtype;
  child public.finance_transactions%rowtype;
  v public.finance_transactions%rowtype;
  fee_amount integer;
  fee_category uuid;
begin
  if public.can_manage_org_finance(p_org) is not true then
    raise insufficient_privilege;
  end if;
  perform 1 from public.finance_periods
    where id = p_period and organization_id = p_org and not is_closed for update;
  if not found then raise exception 'finance_conflict'; end if;

  if p_action in ('update','delete') then
    select * into prev from public.finance_transactions
      where organization_id = p_org and period_id = p_period
        and id = p_id and pl_revision = p_revision for update;
    if not found or (p_action = 'update' and prev.parent_transaction_id is not null) then
      raise exception 'finance_conflict';
    end if;
    select * into child from public.finance_transactions
      where organization_id = p_org and period_id = p_period and parent_transaction_id = p_id for update;
    if child.id is distinct from p_fee_id or child.pl_revision is distinct from p_fee_revision
       or exists(select 1 from public.finance_transactions where parent_transaction_id = p_id
                 and id is distinct from child.id) then
      raise exception 'finance_conflict';
    end if;
    if p_action = 'delete' then
      delete from public.finance_transactions where id = p_id and organization_id = p_org
        and pl_revision = p_revision;
      if not found then raise exception 'finance_conflict'; end if;
      return;
    end if;
  elsif p_action is distinct from 'insert' or p_revision is not null then
    raise exception 'finance_conflict';
  end if;

  v := jsonb_populate_record(null::public.finance_transactions,p_values);
  if v.receipt_path is null then
    v.receipt_path := prev.receipt_path;
  elsif split_part(v.receipt_path,'/',1) <> p_org::text
     or split_part(v.receipt_path,'/',2) <> p_id::text then
    raise exception 'finance_conflict';
  end if;
  perform 1 from public.finance_categories where organization_id = p_org and id = v.category_id
    and kind = v.kind and (not is_archived or id = prev.category_id) for share;
  if not found then raise exception 'finance_conflict'; end if;
  if v.project_id is not null then
    perform 1 from public.finance_projects where organization_id = p_org and id = v.project_id
      and (not is_archived or id = prev.project_id) for share;
    if not found then raise exception 'finance_conflict'; end if;
  end if;

  if p_action = 'insert' then
    if (p_values->>'auto_receipt')::boolean then
      select (coalesce(max(receipt_no::numeric),0)+1)::text into v.receipt_no
        from public.finance_transactions where organization_id = p_org and period_id = p_period
          and receipt_no ~ '^[0-9]{1,30}$';
    end if;
    insert into public.finance_transactions
      (id,organization_id,period_id,occurred_on,kind,category_id,project_id,amount,memo,receipt_no,receipt_path,created_by)
      values (p_id,p_org,p_period,v.occurred_on,v.kind,v.category_id,v.project_id,v.amount,v.memo,v.receipt_no,v.receipt_path,auth.uid());
  else
    update public.finance_transactions set
      occurred_on = v.occurred_on, kind = v.kind, category_id = v.category_id, project_id = v.project_id,
      amount = v.amount, memo = v.memo, receipt_no = v.receipt_no, receipt_path = v.receipt_path, updated_at = now()
      where id = p_id and organization_id = p_org and pl_revision = p_revision;
    if not found then raise exception 'finance_conflict'; end if;
  end if;

  fee_amount := case when v.kind = 'expense' then coalesce((p_values->>'fee')::integer,0) else 0 end;
  if fee_amount > 0 then
    if child.id is null then
      select id into fee_category from public.finance_categories where organization_id = p_org
        and kind = 'expense' and name = '支払手数料' and not is_archived for share;
      if not found then raise exception 'fee_category_missing'; end if;
      insert into public.finance_transactions
        (organization_id,period_id,occurred_on,kind,category_id,project_id,amount,memo,parent_transaction_id,created_by)
        values(p_org,p_period,v.occurred_on,'expense',fee_category,v.project_id,fee_amount,
          coalesce(v.memo || '（振込手数料）','振込手数料'),p_id,auth.uid());
    else
      update public.finance_transactions set amount = fee_amount, occurred_on = v.occurred_on,
        project_id = v.project_id, updated_at = now()
        where id = child.id and organization_id = p_org and pl_revision = p_fee_revision;
      if not found then raise exception 'finance_conflict'; end if;
    end if;
  elsif child.id is not null then
    delete from public.finance_transactions where id = child.id and organization_id = p_org
      and pl_revision = p_fee_revision;
    if not found then raise exception 'finance_conflict'; end if;
  end if;
end;
$$;

revoke all on function public.pl_finance_snapshot(uuid,text),
  public.pl_finance_save_budgets(uuid,uuid,jsonb),
  public.pl_finance_write_transaction(uuid,uuid,uuid,text,integer,uuid,integer,jsonb)
  from public, anon;
grant execute on function public.pl_finance_snapshot(uuid,text),
  public.pl_finance_save_budgets(uuid,uuid,jsonb),
  public.pl_finance_write_transaction(uuid,uuid,uuid,text,integer,uuid,integer,jsonb)
  to authenticated;

create or replace function public.get_invitation_preview(p_token uuid)
returns table(organization_id uuid,organization_name text,invitation_email text,invitation_role text)
language sql stable security definer set search_path='' as $$
 select o.id,o.name,i.email,i.role from (
    select organization_id,email,role from public.club_invitations where token=p_token
    union all
    select organization_id,email,role from public.organization_invitations where token=p_token
 ) i join public.organizations o on o.id=i.organization_id limit 1;
$$;
