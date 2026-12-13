create table if not exists public.schoolpro_finance_user_permissions (
 school_id uuid not null references public.schoolpro_schools(id) on delete cascade,
 user_id uuid not null references auth.users(id) on delete cascade,
 permission text not null check(permission in ('view_finance','submit_imprest','approve_imprest','disburse_imprest','submit_expense','review_expense','reconcile_imprest','configure_forms','export_reports','manage_access')),
 allowed boolean not null default true,
 granted_by uuid references auth.users(id) on delete set null,
 updated_at timestamptz not null default now(),
 primary key(school_id,user_id,permission)
);
alter table public.schoolpro_finance_user_permissions enable row level security;
grant select on public.schoolpro_finance_user_permissions to authenticated;
drop policy if exists "SchoolPro finance user permissions read" on public.schoolpro_finance_user_permissions;
create policy "SchoolPro finance user permissions read" on public.schoolpro_finance_user_permissions
 for select to authenticated using(user_id=auth.uid() or private.has_school_access(school_id,array['proprietor','administrator','accountant','bursar']::public.school_member_role[]));
create or replace function public.schoolpro_set_finance_user_permission(p_school uuid,p_user uuid,p_permission text,p_allowed boolean)
returns void language plpgsql security definer set search_path=''
as $function$
begin
 if auth.uid() is null or not private.schoolpro_operationally_active(p_school) then
  raise exception 'Invalid school member or inactive school.';
 end if;
 if p_permission not in ('view_finance','submit_imprest','approve_imprest','disburse_imprest','submit_expense','review_expense','reconcile_imprest','configure_forms','export_reports','manage_access') then raise exception 'Invalid finance permission.'; end if;
 if not private.has_school_access(p_school,array['proprietor','administrator']::public.school_member_role[]) then raise exception 'Only school proprietors or administrators can assign finance access.'; end if;
 insert into public.schoolpro_finance_user_permissions(school_id,user_id,permission,allowed,granted_by,updated_at)
 select m.school_id,p_user,p_permission,p_allowed,auth.uid(),now() from public.schoolpro_members m where m.user_id=p_user and m.school_id=p_school
 on conflict(school_id,user_id,permission) do update set allowed=excluded.allowed,granted_by=excluded.granted_by,updated_at=now();
 if not found then raise exception 'Target user is not a member of this school.'; end if;
 if p_allowed and p_permission<>'view_finance' then
  insert into public.schoolpro_finance_user_permissions(school_id,user_id,permission,allowed,granted_by,updated_at)
  values(p_school,p_user,'view_finance',true,auth.uid(),now())
  on conflict(school_id,user_id,permission) do update set allowed=true,granted_by=auth.uid(),updated_at=now();
 end if;
end;$function$;
revoke all on function public.schoolpro_set_finance_user_permission(uuid,uuid,text,boolean) from public,anon;
grant execute on function public.schoolpro_set_finance_user_permission(uuid,uuid,text,boolean) to authenticated;
-- Explicit personnel grants are additive for roles without a default grant and can be explicitly denied for default finance roles.
create or replace function private.schoolpro_finance_user_can(p_school uuid,p_permission text)
returns boolean language plpgsql stable security definer set search_path=''
as $function$
declare v_allowed boolean; v_default boolean;
begin
 if auth.uid() is null or not coalesce(private.is_active_account(),false) or not private.schoolpro_operationally_active(p_school) then return false; end if;
 if not exists(select 1 from public.schoolpro_members m where m.school_id=p_school and m.user_id=auth.uid()) then return false; end if;
 select allowed into v_allowed from public.schoolpro_finance_user_permissions where school_id=p_school and user_id=auth.uid() and permission=p_permission;
 if found then return v_allowed; end if;
 if p_permission in ('configure_forms','manage_access') then
  return private.has_school_access(p_school,array['proprietor','administrator']::public.school_member_role[]);
 end if;
 v_default:=private.has_school_access(p_school,array['proprietor','administrator','accountant','bursar']::public.school_member_role[]);
 return v_default;
end;$function$;
-- Replace the role-only RPC guards with action-specific personnel grants.
do $block$
declare v_def text;
begin
 v_def:=pg_get_functiondef('public.schoolpro_review_imprest_request(uuid,text,numeric,text)'::regprocedure);
 v_def:=replace(v_def,'not private.has_school_access(v_request.school_id,array[''proprietor'',''administrator'',''accountant'',''bursar'']::public.school_member_role[])','not private.schoolpro_finance_user_can(v_request.school_id,''approve_imprest'')');
 execute v_def;
 v_def:=pg_get_functiondef('public.schoolpro_disburse_imprest(uuid,numeric)'::regprocedure);
 v_def:=replace(v_def,'not private.has_school_access(v_request.school_id,array[''proprietor'',''administrator'',''accountant'',''bursar'']::public.school_member_role[])','not private.schoolpro_finance_user_can(v_request.school_id,''disburse_imprest'')');
 execute v_def;
 v_def:=pg_get_functiondef('public.schoolpro_reconcile_imprest(uuid,numeric,text)'::regprocedure);
 v_def:=replace(v_def,'not private.has_school_access(v_request.school_id,array[''proprietor'',''administrator'',''accountant'',''bursar'']::public.school_member_role[])','not private.schoolpro_finance_user_can(v_request.school_id,''reconcile_imprest'')');
 execute v_def;
 v_def:=pg_get_functiondef('public.schoolpro_review_expense_entry(uuid,text,text)'::regprocedure);
 v_def:=replace(v_def,'not private.has_school_access(v_expense.school_id,array[''proprietor'',''administrator'',''accountant'',''bursar'']::public.school_member_role[])','not private.schoolpro_finance_user_can(v_expense.school_id,''review_expense'')');
 execute v_def;
end;$block$;

-- Ensure all finance read, submit and form-management paths honor personnel grants.
drop policy if exists "SchoolPro imprest own or finance read" on public.schoolpro_imprest_requests;
create policy "SchoolPro imprest own or finance read" on public.schoolpro_imprest_requests for select to authenticated
 using(requested_by=auth.uid() or (private.schoolpro_finance_user_can(school_id,'view_finance') or private.schoolpro_finance_user_can(school_id,'export_reports') or private.schoolpro_finance_user_can(school_id,'submit_imprest') or private.schoolpro_finance_user_can(school_id,'submit_expense')));
drop policy if exists "SchoolPro finance admins create imprest" on public.schoolpro_imprest_requests;
create policy "SchoolPro finance admins create imprest" on public.schoolpro_imprest_requests for insert to authenticated
 with check(private.schoolpro_operationally_active(school_id) and requested_by=auth.uid() and status='pending'
 and approved_amount is null and disbursed_amount is null and returned_amount=0 and reviewed_by is null
 and disbursed_by is null and reconciled_by is null and private.schoolpro_finance_user_can(school_id,'submit_imprest'));
drop policy if exists "SchoolPro expense own or finance read" on public.schoolpro_expense_entries;
create policy "SchoolPro expense own or finance read" on public.schoolpro_expense_entries for select to authenticated
 using(submitted_by=auth.uid() or private.schoolpro_finance_user_can(school_id,'view_finance'));
drop policy if exists "SchoolPro finance admins submit expenses" on public.schoolpro_expense_entries;
create policy "SchoolPro finance admins submit expenses" on public.schoolpro_expense_entries for insert to authenticated
 with check(private.schoolpro_operationally_active(school_id) and submitted_by=auth.uid() and status='submitted'
 and reviewed_by is null and private.schoolpro_finance_user_can(school_id,'submit_expense'));
drop policy if exists "SchoolPro finance operation audit read" on public.schoolpro_finance_operation_audit;
create policy "SchoolPro finance operation audit read" on public.schoolpro_finance_operation_audit for select to authenticated
 using(private.schoolpro_finance_user_can(school_id,'view_finance'));
drop policy if exists "SchoolPro finance form config read" on public.schoolpro_finance_form_configs;
create policy "SchoolPro finance form config read" on public.schoolpro_finance_form_configs for select to authenticated
 using(private.schoolpro_finance_user_can(school_id,'view_finance'));
drop policy if exists "SchoolPro finance form config manage" on public.schoolpro_finance_form_configs;
create policy "SchoolPro finance form config manage" on public.schoolpro_finance_form_configs for all to authenticated
 using(private.schoolpro_finance_user_can(school_id,'configure_forms'))
 with check(private.schoolpro_finance_user_can(school_id,'configure_forms') and updated_by=auth.uid());

-- Validate custom answers against the school's active form definition on the database.
create or replace function private.validate_schoolpro_finance_custom_fields()
returns trigger language plpgsql security definer set search_path=''
as $function$
declare v_kind text:=tg_argv[0]; v_fields jsonb; v_field jsonb; v_key text; v_value jsonb;
begin
 if new.custom_fields is null or jsonb_typeof(new.custom_fields)<>'object' then raise exception 'Custom form answers must be a JSON object.'; end if;
 select fields into v_fields from public.schoolpro_finance_form_configs where school_id=new.school_id and form_kind=v_kind;
 if v_fields is null then
  if new.custom_fields<>'{}'::jsonb then raise exception 'No custom fields are configured for this school form.'; end if;
  return new;
 end if;
 for v_field in select value from jsonb_array_elements(v_fields) loop
  v_key:=v_field->>'key';v_value:=new.custom_fields->v_key;
  if coalesce((v_field->>'required')::boolean,false) and (v_value is null or v_value='null'::jsonb or v_value='""'::jsonb or (v_field->>'type'='checkbox' and v_value<>'true'::jsonb and v_value<>'false'::jsonb)) then
   raise exception 'Required custom field "%" is missing.',v_field->>'label';
  end if;
  if v_value is null or v_value='null'::jsonb then continue; end if;
  case v_field->>'type'
   when 'text','textarea' then if jsonb_typeof(v_value)<>'string' then raise exception 'Custom field "%" must be text.',v_field->>'label'; end if;
   when 'number' then if jsonb_typeof(v_value) not in ('number','string') or nullif(v_value#>>'{}','') is null or (v_value#>>'{}') !~ '^-?[0-9]+(\.[0-9]+)?$' then raise exception 'Custom field "%" must be a number.',v_field->>'label'; end if;
   when 'date' then if jsonb_typeof(v_value)<>'string' or (v_value#>>'{}') !~ '^\d{4}-\d{2}-\d{2}$' then raise exception 'Custom field "%" must be a date.',v_field->>'label'; end if;
   when 'checkbox' then if jsonb_typeof(v_value)<>'boolean' then raise exception 'Custom field "%" must be yes/no.',v_field->>'label'; end if;
  end case;
 end loop;
 for v_key in select jsonb_object_keys(new.custom_fields) loop
  if not exists(select 1 from jsonb_array_elements(v_fields) f where f->>'key'=v_key) then raise exception 'Unknown custom field "%".',v_key; end if;
 end loop;
 return new;
end;$function$;
drop trigger if exists schoolpro_validate_imprest_custom_fields on public.schoolpro_imprest_requests;
create trigger schoolpro_validate_imprest_custom_fields before insert on public.schoolpro_imprest_requests
 for each row execute function private.validate_schoolpro_finance_custom_fields('imprest');
drop trigger if exists schoolpro_validate_expense_custom_fields on public.schoolpro_expense_entries;
create trigger schoolpro_validate_expense_custom_fields before insert on public.schoolpro_expense_entries
 for each row execute function private.validate_schoolpro_finance_custom_fields('expense');
