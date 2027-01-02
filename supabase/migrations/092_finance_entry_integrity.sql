create function public.pl_guard_finance_entry_092() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'UPDATE' then
    if (new.amount, new.kind, new.period_id, new.organization_id)
        is distinct from (old.amount, old.kind, old.period_id, old.organization_id)
       and exists (select 1 from public.club_expenses90 where txn = old.id and state = 'paid') then
      raise exception 'finance_paid_locked' using errcode = '23514';
    end if;
  end if;

  if not exists (select 1 from public.finance_periods p
    where p.id = new.period_id and p.organization_id = new.organization_id
    and new.occurred_on between p.starts_on and p.ends_on) then
    raise exception 'finance_outside_period' using errcode = '23514';
  end if;
  return new;
end;
$$;
revoke all on function public.pl_guard_finance_entry_092() from public, anon, authenticated;
create trigger pl_guard_finance_entry_092
before insert or update of amount, kind, period_id, organization_id, occurred_on
on public.finance_transactions for each row execute function public.pl_guard_finance_entry_092();
