alter table public.schoolpro_transport_routes
  add column if not exists capacity integer check (capacity is null or capacity > 0),
  add column if not exists departure_time time,
  add column if not exists return_time time,
  add column if not exists service_days text[] not null default '{}',
  add column if not exists insurance_expiry date,
  add column if not exists roadworthiness_expiry date,
  add column if not exists next_service_date date,
  add column if not exists notes text;

alter table public.schoolpro_inventory_assets
  add column if not exists sku text,
  add column if not exists minimum_stock integer not null default 0 check (minimum_stock >= 0),
  add column if not exists unit text,
  add column if not exists unit_cost numeric(12,2) check (unit_cost is null or unit_cost >= 0),
  add column if not exists supplier text;

alter table public.schoolpro_library_books
  add column if not exists category text,
  add column if not exists publisher text,
  add column if not exists publication_year integer check (publication_year is null or publication_year between 1000 and 2200),
  add column if not exists shelf_location text,
  add column if not exists fine_per_day numeric(10,2) not null default 0 check (fine_per_day >= 0),
  add column if not exists replacement_cost numeric(12,2) check (replacement_cost is null or replacement_cost >= 0);

create table if not exists public.schoolpro_inventory_movements (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null,
  asset_id uuid not null references public.schoolpro_inventory_assets(id) on delete cascade,
  movement_type text not null check (movement_type in ('received','issued','adjusted')),
  quantity_delta integer not null check (quantity_delta <> 0),
  balance_after integer not null check (balance_after >= 0),
  reason text,
  performed_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists schoolpro_inventory_movements_school_asset_created_idx
  on public.schoolpro_inventory_movements(school_id,asset_id,created_at desc);
alter table public.schoolpro_inventory_movements enable row level security;
drop policy if exists "inventory movement read" on public.schoolpro_inventory_movements;
create policy "inventory movement read" on public.schoolpro_inventory_movements
  for select to authenticated
  using (
    private.schoolpro_module_allowed(school_id,'inventory')
    and private.has_school_access(school_id, array['proprietor','administrator','inventory_officer']::public.school_member_role[])
  );
grant select on public.schoolpro_inventory_movements to authenticated;

create or replace function public.adjust_schoolpro_inventory_with_reason(
  p_asset uuid, p_delta integer, p_reason text default null
) returns integer
language plpgsql
security definer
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
     or not private.has_school_access(a.school_id, array['proprietor','administrator','inventory_officer']::public.school_member_role[]) then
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
revoke all on function public.adjust_schoolpro_inventory_with_reason(uuid,integer,text) from public, anon;
grant execute on function public.adjust_schoolpro_inventory_with_reason(uuid,integer,text) to authenticated;

create or replace function public.assign_schoolpro_transport(
  p_route uuid, p_student uuid, p_pickup text, p_session text
) returns uuid
language plpgsql
security definer
set search_path to ''
as $function$
declare
  r public.schoolpro_transport_routes;
  aid uuid;
  assigned_count integer;
begin
  if not private.schoolpro_valid_session(p_session) then raise exception 'Choose an academic session'; end if;
  if auth.uid() is null then raise exception 'Please sign in'; end if;
  select * into r from public.schoolpro_transport_routes where id=p_route for update;
  if r.id is null or not r.active then raise exception 'Choose an active school route'; end if;
  if not private.schoolpro_module_allowed(r.school_id,'transport')
     or not private.has_school_access(r.school_id,array['proprietor','administrator','transport_manager']::public.school_member_role[]) then
    raise exception 'School transport permission is required';
  end if;
  perform 1 from public.schoolpro_students where id=p_student and school_id=r.school_id and status='active' for update;
  if not found then raise exception 'Choose an active student from this school'; end if;
  select count(*)::integer into assigned_count from public.schoolpro_student_transport
    where school_id=r.school_id and route_id=r.id and session=p_session and active and student_id<>p_student;
  if r.capacity is not null and assigned_count >= r.capacity then raise exception 'This route has reached its passenger capacity'; end if;
  update public.schoolpro_student_transport set active=false
    where school_id=r.school_id and student_id=p_student and session=p_session and active;
  insert into public.schoolpro_student_transport(school_id,student_id,route_id,pickup_point,active,session)
  values(r.school_id,p_student,p_route,trim(coalesce(p_pickup,'')),true,p_session)
  on conflict(student_id,session) where session is not null
  do update set route_id=excluded.route_id,pickup_point=excluded.pickup_point,active=true
  returning id into aid;
  return aid;
end
$function$;
revoke all on function public.assign_schoolpro_transport(uuid,uuid,text,text) from public, anon;
grant execute on function public.assign_schoolpro_transport(uuid,uuid,text,text) to authenticated;

create or replace function public.return_schoolpro_library_book(p_loan uuid,p_fine numeric default 0)
returns void language plpgsql security definer set search_path to ''
as $function$
declare
  l public.schoolpro_library_loans%rowtype;
  b public.schoolpro_library_books%rowtype;
  fine_amount numeric(10,2);
  overdue_days integer;
begin
  select * into l from public.schoolpro_library_loans where id=p_loan for update;
  if l.id is null then raise exception 'Loan not found'; end if;
  if not private.schoolpro_module_allowed(l.school_id,'library')
     or not (public.schoolpro_member_can_manage(l.school_id) or exists(
       select 1 from public.schoolpro_members m where m.school_id=l.school_id and m.user_id=auth.uid() and m.role::text='librarian'
     )) then raise exception 'Not authorized'; end if;
  if l.returned_at is not null then return; end if;
  select * into b from public.schoolpro_library_books where id=l.book_id and school_id=l.school_id for update;
  if b.id is null then raise exception 'Book record not found'; end if;
  overdue_days := case when l.due_at is null then 0 else greatest(0,current_date-l.due_at::date) end;
  fine_amount := greatest(coalesce(p_fine,0),overdue_days*coalesce(b.fine_per_day,0));
  update public.schoolpro_library_loans set returned_at=now(),fine=fine_amount,status='returned' where id=l.id;
  update public.schoolpro_library_books set available_copies=least(copies,available_copies+1) where id=b.id;
end
$function$;
revoke all on function public.return_schoolpro_library_book(uuid,numeric) from public, anon;
grant execute on function public.return_schoolpro_library_book(uuid,numeric) to authenticated;

create or replace function public.transition_schoolpro_payroll(p_record uuid,p_action text,p_reference text default null)
returns void language plpgsql security invoker set search_path to ''
as $function$
declare v_school uuid; v_status text;
begin
  if auth.uid() is null then raise exception 'Please sign in'; end if;
  select school_id,status into v_school,v_status from public.schoolpro_payroll_records where id=p_record for update;
  if v_school is null then raise exception 'Payroll record not found'; end if;
  if not private.schoolpro_module_allowed(v_school,'payroll')
     or not private.has_school_access(v_school,array['proprietor','administrator','accountant','bursar']::public.school_member_role[]) then
    raise exception 'Not authorized to manage payroll';
  end if;
  if p_action='approve' and v_status='draft' then
    update public.schoolpro_payroll_records set status='approved',approved_by=auth.uid(),approved_at=now() where id=p_record and status='draft';
  elsif p_action='paid' and v_status='approved' then
    if nullif(trim(coalesce(p_reference,'')),'') is null then raise exception 'Enter the bank or transaction reference before recording payment'; end if;
    update public.schoolpro_payroll_records set status='paid',paid_at=now(),payment_reference=trim(p_reference) where id=p_record and status='approved';
  else
    raise exception 'Invalid payroll transition. Drafts can be approved; approved payroll can be marked paid.';
  end if;
  if not found then raise exception 'Payroll status changed; reload and try again'; end if;
end
$function$;
revoke all on function public.transition_schoolpro_payroll(uuid,text,text) from public, anon;
grant execute on function public.transition_schoolpro_payroll(uuid,text,text) to authenticated;
