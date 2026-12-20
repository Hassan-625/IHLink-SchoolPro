drop policy if exists "inventory movement create" on public.schoolpro_inventory_movements;
create policy "inventory movement create" on public.schoolpro_inventory_movements
  for insert to authenticated
  with check (
    private.schoolpro_module_allowed(school_id,'inventory')
    and private.has_school_access(school_id,array['proprietor','administrator','inventory_officer']::public.school_member_role[])
  );

create or replace function public.adjust_schoolpro_inventory_with_reason(
  p_asset uuid, p_delta integer, p_reason text default null
) returns integer
language plpgsql
security invoker
set search_path to ''
as $function$
declare
  a public.schoolpro_inventory_assets%rowtype;
  q integer;
begin
  if auth.uid() is null then raise exception 'Please sign in'; end if;
  if p_delta is null or p_delta = 0 then raise exception 'Enter a non-zero stock change'; end if;
  select * into a from public.schoolpro_inventory_assets where id=p_asset for update;
  if a.id is null then raise exception 'Asset not found'; end if;
  if not private.schoolpro_module_allowed(a.school_id,'inventory')
     or not private.has_school_access(a.school_id,array['proprietor','administrator','inventory_officer']::public.school_member_role[]) then
    raise exception 'Not authorized to manage inventory';
  end if;
  q := a.quantity + p_delta;
  if q < 0 then raise exception 'Inventory cannot become negative'; end if;
  update public.schoolpro_inventory_assets set quantity=q where id=a.id;
  insert into public.schoolpro_inventory_movements
    (school_id,asset_id,movement_type,quantity_delta,balance_after,reason,performed_by)
  values
    (a.school_id,a.id,case when p_delta > 0 then 'received' else 'issued' end,p_delta,q,nullif(trim(coalesce(p_reason,'')),''),auth.uid());
  return q;
end
$function$;
revoke all on function public.adjust_schoolpro_inventory_with_reason(uuid,integer,text) from public,anon;
grant execute on function public.adjust_schoolpro_inventory_with_reason(uuid,integer,text) to authenticated;

create or replace function public.return_schoolpro_library_book(p_loan uuid,p_fine numeric default 0)
returns void language plpgsql security invoker set search_path to ''
as $function$
declare
  l public.schoolpro_library_loans%rowtype;
  b public.schoolpro_library_books%rowtype;
  fine_amount numeric(10,2);
  overdue_days integer;
begin
  if auth.uid() is null then raise exception 'Please sign in'; end if;
  select * into l from public.schoolpro_library_loans where id=p_loan for update;
  if l.id is null then raise exception 'Loan not found'; end if;
  if not private.schoolpro_module_allowed(l.school_id,'library')
     or not (public.schoolpro_member_can_manage(l.school_id) or exists(
       select 1 from public.schoolpro_members m
       where m.school_id=l.school_id and m.user_id=auth.uid() and m.role::text='librarian'
     )) then raise exception 'Not authorized'; end if;
  if l.returned_at is not null then return; end if;
  select * into b from public.schoolpro_library_books
    where id=l.book_id and school_id=l.school_id for update;
  if b.id is null then raise exception 'Book record not found'; end if;
  overdue_days := case when l.due_at is null then 0 else greatest(0,current_date-l.due_at::date) end;
  fine_amount := greatest(coalesce(p_fine,0),overdue_days*coalesce(b.fine_per_day,0));
  update public.schoolpro_library_loans
    set returned_at=now(),fine=fine_amount,status='returned' where id=l.id;
  update public.schoolpro_library_books
    set available_copies=least(copies,available_copies+1) where id=b.id;
end
$function$;
revoke all on function public.return_schoolpro_library_book(uuid,numeric) from public,anon;
grant execute on function public.return_schoolpro_library_book(uuid,numeric) to authenticated;