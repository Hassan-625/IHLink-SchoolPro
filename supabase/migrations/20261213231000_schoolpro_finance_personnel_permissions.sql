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
 for select to authenticated using(private.has_school_access(school_id,array['proprietor','administrator','accountant','bursar']::public.school_member_role[]));
create or replace function private.schoolpro_finance_user_can(p_school uuid,p_permission text)
returns boolean language plpgsql stable security definer set search_path=''
as $function$
declare v_allowed boolean; v_role_default boolean;
begin
 if auth.uid() is null or not coalesce(private.is_active_account(),false) or not private.schoolpro_operationally_active(p_school) then return false; end if;
 if not exists(select 1 from public.schoolpro_members m where m.school_id=p_school and m.user_id=auth.uid()) then return false; end if;
 select allowed into v_allowed from public.schoolpro_finance_user_permissions
 where school_id=p_school and user_id=auth.uid() and permission=p_permission;
 if found then return v_allowed; end if;
 v_role_default:=private.has_school_access(p_school,array['proprietor','administrator','accountant','bursar']::public.school_member_role[]);
 if p_permission in ('view_finance','submit_imprest','submit_expense','export_reports') then return v_role_default; end if;
 return v_role_default;
end;$function$;
create or replace function public.schoolpro_set_finance_user_permission(p_user uuid,p_permission text,p_allowed boolean)
returns void language plpgsql security definer set search_path=''
as $function$
begin
 if auth.uid() is null or not private.schoolpro_operationally_active((select school_id from public.schoolpro_members where user_id=p_user limit 1)) then
  raise exception 'Invalid school member or inactive school.';
 end if;
 if p_permission not in ('view_finance','submit_imprest','approve_imprest','disburse_imprest','submit_expense','review_expense','reconcile_imprest','configure_forms','export_reports','manage_access') then raise exception 'Invalid finance permission.'; end if;
 if not private.has_school_access((select school_id from public.schoolpro_members where user_id=p_user limit 1),array['proprietor','administrator']::public.school_member_role[]) then raise exception 'Only school proprietors or administrators can assign finance access.'; end if;
 insert into public.schoolpro_finance_user_permissions(school_id,user_id,permission,allowed,granted_by,updated_at)
 select m.school_id,p_user,p_permission,p_allowed,auth.uid(),now() from public.schoolpro_members m where m.user_id=p_user
 on conflict(school_id,user_id,permission) do update set allowed=excluded.allowed,granted_by=excluded.granted_by,updated_at=now();
 if not found then raise exception 'Target user is not a member of this school.'; end if;
end;$function$;
revoke all on function public.schoolpro_set_finance_user_permission(uuid,text,boolean) from public,anon;
grant execute on function public.schoolpro_set_finance_user_permission(uuid,text,boolean) to authenticated;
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
