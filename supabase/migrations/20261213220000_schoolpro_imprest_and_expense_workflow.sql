create table if not exists public.schoolpro_imprest_requests (
 id uuid primary key default gen_random_uuid(),
 school_id uuid not null references public.schoolpro_schools(id) on delete cascade,
 session text not null,
 category text not null check (category in ('stationery','maintenance','utilities','transport','events','welfare','equipment','other')),
 purpose text not null check (length(trim(purpose)) between 3 and 1500),
 requested_amount numeric(12,2) not null check (requested_amount>0),
 required_by date not null,
 status text not null default 'pending' check (status in ('pending','approved','rejected','disbursed','reconciled')),
 approved_amount numeric(12,2) check (approved_amount is null or approved_amount>0),
 disbursed_amount numeric(12,2) check (disbursed_amount is null or disbursed_amount>0),
 returned_amount numeric(12,2) not null default 0 check (returned_amount>=0),
 requested_by uuid not null references auth.users(id) on delete restrict,
 reviewed_by uuid references auth.users(id) on delete set null,
 reviewed_at timestamptz,
 review_note text,
 disbursed_by uuid references auth.users(id) on delete set null,
 disbursed_at timestamptz,
 reconciled_by uuid references auth.users(id) on delete set null,
 reconciled_at timestamptz,
 reconciliation_note text,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 constraint schoolpro_imprest_approved_amount_limit check (approved_amount is null or approved_amount<=requested_amount),
 constraint schoolpro_imprest_disbursed_amount_limit check (disbursed_amount is null or (approved_amount is not null and disbursed_amount<=approved_amount))
);

create table if not exists public.schoolpro_expense_entries (
 id uuid primary key default gen_random_uuid(),
 school_id uuid not null references public.schoolpro_schools(id) on delete cascade,
 session text not null,
 imprest_id uuid references public.schoolpro_imprest_requests(id) on delete set null,
 category text not null check (category in ('stationery','maintenance','utilities','transport','events','welfare','equipment','other')),
 description text not null check (length(trim(description)) between 3 and 1500),
 payee text,
 expense_date date not null,
 amount numeric(12,2) not null check (amount>0),
 receipt_reference text,
 status text not null default 'submitted' check (status in ('submitted','approved','rejected')),
 submitted_by uuid not null references auth.users(id) on delete restrict,
 reviewed_by uuid references auth.users(id) on delete set null,
 reviewed_at timestamptz,
 review_note text,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now()
);

create table if not exists public.schoolpro_finance_operation_audit (
 id uuid primary key default gen_random_uuid(),
 school_id uuid not null references public.schoolpro_schools(id) on delete cascade,
 entity_type text not null check (entity_type in ('imprest','expense')),
 entity_id uuid not null,
 action text not null,
 actor_id uuid references auth.users(id) on delete set null,
 old_status text,
 new_status text,
 details jsonb not null default '{}'::jsonb,
 created_at timestamptz not null default now()
);

create index if not exists schoolpro_imprest_school_session_status_idx
 on public.schoolpro_imprest_requests(school_id,session,status,created_at desc);
create index if not exists schoolpro_expenses_school_session_status_idx
 on public.schoolpro_expense_entries(school_id,session,status,expense_date desc);
create index if not exists schoolpro_expenses_imprest_status_idx
 on public.schoolpro_expense_entries(imprest_id,status);
create index if not exists schoolpro_finance_operation_audit_school_created_idx
 on public.schoolpro_finance_operation_audit(school_id,created_at desc);

alter table public.schoolpro_imprest_requests enable row level security;
alter table public.schoolpro_expense_entries enable row level security;
alter table public.schoolpro_finance_operation_audit enable row level security;

grant select,insert on public.schoolpro_imprest_requests to authenticated;
grant select,insert on public.schoolpro_expense_entries to authenticated;
grant select on public.schoolpro_finance_operation_audit to authenticated;

create policy "SchoolPro imprest own or finance read"
 on public.schoolpro_imprest_requests for select to authenticated
 using (
  requested_by=auth.uid()
  or private.has_school_access(school_id,array['proprietor','administrator','accountant','bursar']::public.school_member_role[])
 );

create policy "SchoolPro finance admins create imprest"
 on public.schoolpro_imprest_requests for insert to authenticated
 with check (
  private.schoolpro_operationally_active(school_id)
  and requested_by=auth.uid()
  and status='pending'
  and approved_amount is null
  and disbursed_amount is null
  and returned_amount=0
  and reviewed_by is null
  and disbursed_by is null
  and reconciled_by is null
  and private.has_school_access(school_id,array['proprietor','administrator','accountant','bursar']::public.school_member_role[])
 );

create policy "SchoolPro expense own or finance read"
 on public.schoolpro_expense_entries for select to authenticated
 using (
  submitted_by=auth.uid()
  or private.has_school_access(school_id,array['proprietor','administrator','accountant','bursar']::public.school_member_role[])
 );

create policy "SchoolPro finance admins submit expenses"
 on public.schoolpro_expense_entries for insert to authenticated
 with check (
  private.schoolpro_operationally_active(school_id)
  and submitted_by=auth.uid()
  and status='submitted'
  and reviewed_by is null
  and private.has_school_access(school_id,array['proprietor','administrator','accountant','bursar']::public.school_member_role[])
 );

create policy "SchoolPro finance operation audit read"
 on public.schoolpro_finance_operation_audit for select to authenticated
 using (
  private.has_school_access(school_id,array['proprietor','administrator','accountant','bursar']::public.school_member_role[])
 );

create or replace function private.validate_schoolpro_expense_entry()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
declare v_request public.schoolpro_imprest_requests;
begin
 if new.imprest_id is null then return new; end if;
 select * into v_request from public.schoolpro_imprest_requests
 where id=new.imprest_id and school_id=new.school_id and session=new.session;
 if v_request.id is null or v_request.status<>'disbursed' then
  raise exception 'An expense can only be linked to a disbursed imprest from the same school and session.';
 end if;
 if v_request.requested_by<>auth.uid()
  and not private.has_school_access(new.school_id,array['proprietor','administrator','accountant','bursar']::public.school_member_role[]) then
  raise exception 'You can only record expenses against your own imprest request.';
 end if;
 return new;
end;
$function$;

drop trigger if exists schoolpro_validate_expense_entry on public.schoolpro_expense_entries;
create trigger schoolpro_validate_expense_entry
 before insert on public.schoolpro_expense_entries
 for each row execute function private.validate_schoolpro_expense_entry();

create or replace function private.audit_schoolpro_finance_operation_insert()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
declare v_type text;
begin
 v_type:=case when tg_table_name='schoolpro_imprest_requests' then 'imprest' else 'expense' end;
 if v_type='imprest' then
  insert into public.schoolpro_finance_operation_audit(school_id,entity_type,entity_id,action,actor_id,new_status,details)
  values(new.school_id,v_type,new.id,'created',auth.uid(),new.status,jsonb_build_object('amount',new.requested_amount,'category',new.category));
 else
  insert into public.schoolpro_finance_operation_audit(school_id,entity_type,entity_id,action,actor_id,new_status,details)
  values(new.school_id,v_type,new.id,'created',auth.uid(),new.status,jsonb_build_object('amount',new.amount,'category',new.category));
 end if;
 return new;
end;
$function$;

drop trigger if exists schoolpro_audit_imprest_insert on public.schoolpro_imprest_requests;
create trigger schoolpro_audit_imprest_insert after insert on public.schoolpro_imprest_requests
 for each row execute function private.audit_schoolpro_finance_operation_insert();
drop trigger if exists schoolpro_audit_expense_insert on public.schoolpro_expense_entries;
create trigger schoolpro_audit_expense_insert after insert on public.schoolpro_expense_entries
 for each row execute function private.audit_schoolpro_finance_operation_insert();

create or replace function public.schoolpro_review_imprest_request(
 p_request uuid,p_decision text,p_approved_amount numeric default null,p_note text default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $function$
declare v_request public.schoolpro_imprest_requests; v_amount numeric(12,2);
begin
 select * into v_request from public.schoolpro_imprest_requests where id=p_request for update;
 if v_request.id is null then raise exception 'Imprest request not found.'; end if;
 if auth.uid() is null or not private.schoolpro_operationally_active(v_request.school_id)
  or not private.has_school_access(v_request.school_id,array['proprietor','administrator','accountant','bursar']::public.school_member_role[]) then
  raise exception 'You are not authorised to review imprest requests.';
 end if;
 if v_request.status<>'pending' then raise exception 'Only pending imprest requests can be reviewed.'; end if;
 if p_decision is null or p_decision not in ('approve','reject') then raise exception 'Choose approve or reject.'; end if;
 v_amount:=coalesce(p_approved_amount,v_request.requested_amount);
 if p_decision='approve' and (v_amount<=0 or v_amount>v_request.requested_amount) then
  raise exception 'Approved amount must be greater than zero and cannot exceed the requested amount.';
 end if;
 update public.schoolpro_imprest_requests
 set status=case when p_decision='approve' then 'approved' else 'rejected' end,
  approved_amount=case when p_decision='approve' then v_amount else null end,
  reviewed_by=auth.uid(),reviewed_at=now(),review_note=nullif(btrim(p_note),''),
  updated_at=now()
 where id=p_request;
 insert into public.schoolpro_finance_operation_audit(school_id,entity_type,entity_id,action,actor_id,old_status,new_status,details)
 values(v_request.school_id,'imprest',p_request,'reviewed',auth.uid(),v_request.status,
  case when p_decision='approve' then 'approved' else 'rejected' end,
  jsonb_build_object('approved_amount',case when p_decision='approve' then v_amount else null end,'note',p_note));
end;
$function$;

create or replace function public.schoolpro_disburse_imprest(
 p_request uuid,p_disbursed_amount numeric default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $function$
declare v_request public.schoolpro_imprest_requests; v_amount numeric(12,2);
begin
 select * into v_request from public.schoolpro_imprest_requests where id=p_request for update;
 if v_request.id is null then raise exception 'Imprest request not found.'; end if;
 if auth.uid() is null or not private.schoolpro_operationally_active(v_request.school_id)
  or not private.has_school_access(v_request.school_id,array['proprietor','administrator','accountant','bursar']::public.school_member_role[]) then
  raise exception 'You are not authorised to disburse imprest funds.';
 end if;
 if v_request.status<>'approved' then raise exception 'Only approved imprest requests can be disbursed.'; end if;
 v_amount:=coalesce(p_disbursed_amount,v_request.approved_amount);
 if v_amount is null or v_amount<=0 or v_amount>v_request.approved_amount then
  raise exception 'Disbursement must be greater than zero and cannot exceed the approved amount.';
 end if;
 update public.schoolpro_imprest_requests set status='disbursed',disbursed_amount=v_amount,
  disbursed_by=auth.uid(),disbursed_at=now(),updated_at=now() where id=p_request;
 insert into public.schoolpro_finance_operation_audit(school_id,entity_type,entity_id,action,actor_id,old_status,new_status,details)
 values(v_request.school_id,'imprest',p_request,'disbursed',auth.uid(),'approved','disbursed',jsonb_build_object('disbursed_amount',v_amount));
end;
$function$;

create or replace function public.schoolpro_reconcile_imprest(
 p_request uuid,p_returned_amount numeric,p_note text default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $function$
declare v_request public.schoolpro_imprest_requests; v_expenses numeric(12,2);
begin
 select * into v_request from public.schoolpro_imprest_requests where id=p_request for update;
 if v_request.id is null then raise exception 'Imprest request not found.'; end if;
 if auth.uid() is null or not coalesce(private.is_active_account(),false) or not private.schoolpro_operationally_active(v_request.school_id)
  or (v_request.requested_by<>auth.uid() and not private.has_school_access(v_request.school_id,array['proprietor','administrator','accountant','bursar']::public.school_member_role[])) then
  raise exception 'You are not authorised to reconcile this imprest.';
 end if;
 if v_request.status<>'disbursed' then raise exception 'Only disbursed imprest requests can be reconciled.'; end if;
 if p_returned_amount is null or p_returned_amount<0 then raise exception 'Returned balance cannot be negative.'; end if;
 select coalesce(sum(amount),0) into v_expenses from public.schoolpro_expense_entries
 where imprest_id=p_request and status='approved';
 if round(v_expenses+p_returned_amount,2)<>round(v_request.disbursed_amount,2) then
  raise exception 'Reconciliation must account for the full disbursement: approved expenses plus returned balance must equal the amount disbursed.';
 end if;
 update public.schoolpro_imprest_requests set status='reconciled',returned_amount=p_returned_amount,
  reconciled_by=auth.uid(),reconciled_at=now(),reconciliation_note=nullif(btrim(p_note),''),
  updated_at=now() where id=p_request;
 insert into public.schoolpro_finance_operation_audit(school_id,entity_type,entity_id,action,actor_id,old_status,new_status,details)
 values(v_request.school_id,'imprest',p_request,'reconciled',auth.uid(),'disbursed','reconciled',
  jsonb_build_object('approved_expenses',v_expenses,'returned_amount',p_returned_amount,'disbursed_amount',v_request.disbursed_amount,'note',p_note));
end;
$function$;

create or replace function public.schoolpro_review_expense_entry(
 p_expense uuid,p_decision text,p_note text default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $function$
declare v_expense public.schoolpro_expense_entries; v_request public.schoolpro_imprest_requests; v_total numeric(12,2);
begin
 select * into v_expense from public.schoolpro_expense_entries where id=p_expense for update;
 if v_expense.id is null then raise exception 'Expense entry not found.'; end if;
 if auth.uid() is null or not private.schoolpro_operationally_active(v_expense.school_id)
  or not private.has_school_access(v_expense.school_id,array['proprietor','administrator','accountant','bursar']::public.school_member_role[]) then
  raise exception 'You are not authorised to review expenses.';
 end if;
 if v_expense.status<>'submitted' then raise exception 'Only submitted expenses can be reviewed.'; end if;
 if p_decision is null or p_decision not in ('approve','reject') then raise exception 'Choose approve or reject.'; end if;
 if p_decision='approve' and v_expense.imprest_id is not null then
  select * into v_request from public.schoolpro_imprest_requests where id=v_expense.imprest_id for update;
  if v_request.id is null or v_request.status<>'disbursed' then raise exception 'The linked imprest is not open for expenses.'; end if;
  select coalesce(sum(amount),0) into v_total from public.schoolpro_expense_entries
   where imprest_id=v_expense.imprest_id and status='approved' and id<>p_expense;
  if v_total+v_expense.amount>v_request.disbursed_amount then
   raise exception 'Approved expenses cannot exceed the amount disbursed for this imprest.';
  end if;
 end if;
 update public.schoolpro_expense_entries set status=case when p_decision='approve' then 'approved' else 'rejected' end,
  reviewed_by=auth.uid(),reviewed_at=now(),review_note=nullif(btrim(p_note),''),updated_at=now()
 where id=p_expense;
 insert into public.schoolpro_finance_operation_audit(school_id,entity_type,entity_id,action,actor_id,old_status,new_status,details)
 values(v_expense.school_id,'expense',p_expense,'reviewed',auth.uid(),v_expense.status,
  case when p_decision='approve' then 'approved' else 'rejected' end,
  jsonb_build_object('amount',v_expense.amount,'imprest_id',v_expense.imprest_id,'note',p_note));
end;
$function$;

revoke all on function public.schoolpro_review_imprest_request(uuid,text,numeric,text) from public,anon;
revoke all on function public.schoolpro_disburse_imprest(uuid,numeric) from public,anon;
revoke all on function public.schoolpro_reconcile_imprest(uuid,numeric,text) from public,anon;
revoke all on function public.schoolpro_review_expense_entry(uuid,text,text) from public,anon;
grant execute on function public.schoolpro_review_imprest_request(uuid,text,numeric,text) to authenticated;
grant execute on function public.schoolpro_disburse_imprest(uuid,numeric) to authenticated;
grant execute on function public.schoolpro_reconcile_imprest(uuid,numeric,text) to authenticated;
grant execute on function public.schoolpro_review_expense_entry(uuid,text,text) to authenticated;
