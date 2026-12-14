begin;
alter table public.schoolpro_staff_disciplinary_cases
 drop constraint if exists schoolpro_staff_disciplinary_cases_action_type_check;
alter table public.schoolpro_staff_disciplinary_cases
 add constraint schoolpro_staff_disciplinary_cases_action_type_check
 check(action_type in ('verbal_warning','query','written_warning','final_warning','investigation','performance_plan','suspension','dismissal','expulsion'));

create or replace function public.schoolpro_create_staff_disciplinary_case(
 p_school uuid,p_member uuid,p_action text,p_severity text,
 p_summary text,p_details text default null,p_effective_at timestamptz default now()
) returns uuid language plpgsql security definer set search_path=''
as $function$
declare v_case uuid; v_reason text;
begin
 if auth.uid() is null or not private.is_active_account()
  or not private.schoolpro_module_allowed(p_school,'staff')
  or not private.has_school_access(p_school,array['proprietor','administrator','hr_officer']::public.school_member_role[]) then
  raise exception 'HR or school leadership access is required';
 end if;
 if p_action not in ('verbal_warning','query','written_warning','final_warning','investigation','performance_plan','suspension','dismissal','expulsion')
  or p_severity not in ('low','moderate','high','critical')
  or length(btrim(coalesce(p_summary,''))) not between 10 and 500 then
  raise exception 'Choose a valid action, severity and case summary';
 end if;
 if not exists(select 1 from public.schoolpro_members m where m.id=p_member and m.school_id=p_school
  and (m.status='active' or (p_action in ('dismissal','expulsion') and m.status='suspended' and m.employment_status<>'dismissed'))) then
  raise exception 'Choose an eligible active or suspended staff membership';
 end if;
 if p_effective_at>now() then raise exception 'Future-dated disciplinary actions are not supported; use an approved HR decision when effective'; end if;
 if p_action in ('suspension','dismissal','expulsion')
  and not private.has_school_access(p_school,array['proprietor','administrator']::public.school_member_role[]) then
  raise exception 'Only the proprietor or administrator can execute suspension, dismissal or expulsion';
 end if;
 insert into public.schoolpro_staff_disciplinary_cases(school_id,member_id,action_type,severity,summary,details,status,effective_at,created_by)
 values(p_school,p_member,p_action,p_severity,btrim(p_summary),nullif(btrim(coalesce(p_details,'')),''),
  'open',coalesce(p_effective_at,now()),auth.uid()) returning id into v_case;
 if p_action in ('suspension','dismissal','expulsion') then
  v_reason:='Disciplinary case '||v_case::text||': '||btrim(p_summary);
  if exists(select 1 from public.schoolpro_members m where m.id=p_member and m.status='active') then
   perform private.schoolpro_set_member_suspension_state(p_school,p_member,true,v_reason);
  end if;
  if p_action in ('dismissal','expulsion') then
   update public.schoolpro_members set employment_status='dismissed' where id=p_member and school_id=p_school;
  end if;
 end if;
 update public.schoolpro_staff_disciplinary_cases set status='action_issued',updated_at=now() where id=v_case;
 return v_case;
end;$function$;
revoke all on function public.schoolpro_create_staff_disciplinary_case(uuid,uuid,text,text,text,text,timestamptz) from public,anon;
grant execute on function public.schoolpro_create_staff_disciplinary_case(uuid,uuid,text,text,text,text,timestamptz) to authenticated;
commit;
