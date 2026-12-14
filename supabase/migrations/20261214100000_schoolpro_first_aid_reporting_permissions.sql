-- Give teachers/class teachers incident-reporting access without exposing the wider medical module.
CREATE OR REPLACE FUNCTION public.schoolpro_user_permissions(p_school uuid)
 RETURNS text[]
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  m public.schoolpro_members;
  base text[];
  extra text[];
begin
  if auth.uid() is null then
    return array[]::text[];
  end if;

  select * into m
    from public.schoolpro_members
   where school_id = p_school
     and user_id = auth.uid()
   limit 1;

  if exists (
    select 1 from public.schoolpro_schools
    where id = p_school and owner_id = auth.uid()
  ) or private.is_admin(array['super_admin']::public.user_role[]) then
    return array[
      'dashboard','students','results','reports','finance','classes','subjects',
      'attendance','timetable','assignments','admissions','cbt','library','staff',
      'parents','transport','hostel','inventory','discipline','games','medical','documents',
      'announcements','operations','roles','branding','payroll','calendar',
      'lesson-notes','leave','promotions','games','first-aid-report','first-aid-manage','notifications'
    ]::text[];
  end if;

  if m.id is null or m.status <> 'active' then
    return array[]::text[];
  end if;

  if m.role = 'proprietor' then
    return array[
      'dashboard','students','results','reports','finance','classes','subjects',
      'attendance','timetable','assignments','admissions','cbt','library','staff',
      'parents','transport','hostel','inventory','discipline','games','medical','documents',
      'announcements','operations','roles','branding','payroll','calendar',
      'lesson-notes','leave','promotions','games','first-aid-report','first-aid-manage','notifications'
    ]::text[];
  end if;

  if m.role = 'administrator' and m.position_title = 'Principal' then
    return array[
      'dashboard','students','results','reports','finance','classes','subjects',
      'attendance','timetable','assignments','admissions','cbt','library','staff',
      'parents','transport','hostel','inventory','discipline','games','medical','documents',
      'announcements','operations','roles','branding','payroll','calendar',
      'lesson-notes','leave','promotions','games','first-aid-report','first-aid-manage','notifications'
    ]::text[];
  end if;

  base := case m.role
    when 'vice_principal' then array['dashboard','students','results','reports','classes','subjects','attendance','timetable','assignments','cbt','discipline','documents','announcements','calendar','first-aid-report','first-aid-manage','notifications']
    when 'head_teacher' then array['dashboard','students','results','reports','classes','subjects','attendance','timetable','assignments','lesson-notes','documents','announcements','calendar','first-aid-report','first-aid-manage','notifications']
    when 'counsellor' then array['dashboard','students','discipline','parents','announcements','notifications']
    when 'discipline_master' then array['dashboard','students','discipline','notifications']
    when 'game_master' then array['dashboard','students','games','notifications']
    when 'receptionist' then array['dashboard','admissions','parents','announcements','calendar','notifications']
    when 'administrator' then array['dashboard','students','results','reports','finance','classes','subjects','attendance','timetable','assignments','admissions','cbt','library','staff','parents','transport','hostel','inventory','discipline','games','medical','documents','announcements','operations','roles','branding','payroll','calendar','lesson-notes','leave','promotions','games','first-aid-report','first-aid-manage','notifications']
    when 'bursar' then array['dashboard','finance','students','notifications']
    when 'accountant' then array['dashboard','finance','students','reports','notifications']
    when 'teacher' then array['reports','discipline','dashboard','results','attendance','assignments','subjects','timetable','lesson-notes','announcements','cbt','first-aid-report','notifications']
    when 'class_teacher' then array['reports','discipline','dashboard','students','results','attendance','assignments','subjects','timetable','lesson-notes','announcements','first-aid-report','notifications']
    when 'exam_officer' then array['dashboard','results','reports','cbt','students','classes','subjects','documents','notifications']
    when 'registrar' then array['dashboard','students','classes','parents','documents','notifications']
    when 'admissions_officer' then array['dashboard','admissions','students','documents','notifications']
    when 'librarian' then array['dashboard','library','students','notifications']
    when 'nurse' then array['dashboard','medical','students','first-aid-report','first-aid-manage','notifications']
    when 'hostel_manager' then array['dashboard','hostel','students','notifications']
    when 'transport_manager' then array['dashboard','transport','students','notifications']
    when 'inventory_officer' then array['dashboard','inventory','notifications']
    when 'hr_officer' then array['dashboard','staff','leave','payroll','notifications']
    when 'it_admin' then array['dashboard','roles','branding','operations','notifications']
    else array['dashboard','notifications']
  end;

  select array_agg(permission)
    into extra
    from public.schoolpro_member_permissions
   where member_id = m.id
     and allowed = true;

  return (
    select array_agg(distinct x)
      from unnest(base || coalesce(extra, array[]::text[])) x
     where not exists (
       select 1
         from public.schoolpro_member_permissions p
        where p.member_id = m.id
          and p.permission = x
          and p.allowed = false
     )
  );
end;
$function$
;

create or replace function private.schoolpro_first_aid_manager(p_school uuid)
returns boolean language sql stable security definer set search_path=''
as $function$
 select auth.uid() is not null and coalesce(private.is_active_account(),false)
  and private.schoolpro_operationally_active(p_school)
  and (private.schoolpro_module_allowed(p_school,'medical') or private.schoolpro_module_allowed(p_school,'first-aid-manage'))
  and private.has_school_access(p_school,array['proprietor','administrator','vice_principal','head_teacher','nurse']::public.school_member_role[])
$function$;

create or replace function private.schoolpro_first_aid_reporter(p_school uuid)
returns boolean language sql stable security definer set search_path=''
as $function$
 select auth.uid() is not null and coalesce(private.is_active_account(),false)
  and private.schoolpro_operationally_active(p_school)
  and (private.schoolpro_module_allowed(p_school,'medical')
       or private.schoolpro_module_allowed(p_school,'first-aid-report')
       or private.schoolpro_module_allowed(p_school,'first-aid-manage'))
  and private.has_school_access(p_school,array['proprietor','administrator','vice_principal','head_teacher','nurse','teacher','class_teacher']::public.school_member_role[])
$function$;

drop policy if exists "SchoolPro first aid records authorised read" on public.schoolpro_first_aid_records;
create policy "SchoolPro first aid records authorised read" on public.schoolpro_first_aid_records
 for select to authenticated using(
  private.schoolpro_first_aid_manager(school_id)
  or (recorded_by=auth.uid() and coalesce(private.is_active_account(),false)
      and private.schoolpro_operationally_active(school_id)
      and private.schoolpro_first_aid_reporter(school_id)
      and exists(select 1 from public.schoolpro_members m where m.school_id=schoolpro_first_aid_records.school_id and m.user_id=auth.uid() and m.status='active'))
  or exists(select 1 from public.schoolpro_members m where m.id=attended_by and m.school_id=schoolpro_first_aid_records.school_id and m.user_id=auth.uid() and m.status='active' and private.schoolpro_module_allowed(schoolpro_first_aid_records.school_id,'medical'))
  or exists(select 1 from public.schoolpro_members m where m.id=member_id and m.school_id=schoolpro_first_aid_records.school_id and m.user_id=auth.uid() and m.status='active' and private.schoolpro_module_allowed(schoolpro_first_aid_records.school_id,'medical'))
 );

drop policy if exists "SchoolPro first aid events authorised read" on public.schoolpro_first_aid_record_events;
create policy "SchoolPro first aid events authorised read" on public.schoolpro_first_aid_record_events
 for select to authenticated using(
  private.schoolpro_first_aid_manager(school_id)
  or (coalesce(private.is_active_account(),false)
      and private.schoolpro_operationally_active(school_id)
      and private.schoolpro_first_aid_reporter(school_id)
      and exists(select 1 from public.schoolpro_first_aid_records r
       where r.id=schoolpro_first_aid_record_events.first_aid_record_id
        and r.school_id=schoolpro_first_aid_record_events.school_id
        and (r.recorded_by=auth.uid()
         and exists(select 1 from public.schoolpro_members own where own.school_id=r.school_id and own.user_id=auth.uid() and own.status='active')
         or exists(select 1 from public.schoolpro_members m where m.id=r.attended_by and m.school_id=r.school_id and m.user_id=auth.uid() and m.status='active')
         or exists(select 1 from public.schoolpro_members own_person where own_person.id=r.member_id and own_person.school_id=r.school_id and own_person.user_id=auth.uid() and own_person.status='active'))))
 );
