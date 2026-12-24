create or replace function public.can_manage_org_finance(p_org uuid)
returns boolean language sql stable security definer set search_path='' as $$
 select exists (select from public.organization_members m where m.organization_id=p_org
   and m.user_id=auth.uid() and (m.role='owner' or m.can_manage_finance));
$$;

create policy pl_tasks_membership on public.tasks as restrictive for all to authenticated,anon
 using (public.is_org_member(organization_id)) with check(public.is_org_member(organization_id));
create policy pl_event_create on public.events as restrictive for insert to authenticated,anon
 with check(public.can_manage_org_posts(organization_id) and exists(select from public.organizations where id=organization_id and is_approved));
create policy pl_event_change on public.events as restrictive for update to authenticated,anon
 using(public.can_manage_org_posts(organization_id) and exists(select from public.organizations where id=organization_id and is_approved));
create policy pl_event_remove on public.events as restrictive for delete to authenticated,anon
 using(public.can_manage_org_posts(organization_id) and exists(select from public.organizations where id=organization_id and is_approved));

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
