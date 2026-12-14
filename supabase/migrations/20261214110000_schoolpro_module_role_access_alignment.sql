-- Align the module route gates with the roles already authorised by each workflow.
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
      'lesson-notes','leave','promotions','games','first-aid-report','first-aid-manage','sickness-review','staff-assessment-self','finance-personnel','family-behaviour','care-management','parent-meetings','notifications'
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
      'lesson-notes','leave','promotions','games','first-aid-report','first-aid-manage','sickness-review','staff-assessment-self','finance-personnel','family-behaviour','care-management','parent-meetings','notifications'
    ]::text[];
  end if;

  if m.role = 'administrator' and m.position_title = 'Principal' then
    return array[
      'dashboard','students','results','reports','finance','classes','subjects',
      'attendance','timetable','assignments','admissions','cbt','library','staff',
      'parents','transport','hostel','inventory','discipline','games','medical','documents',
      'announcements','operations','roles','branding','payroll','calendar',
      'lesson-notes','leave','promotions','games','first-aid-report','first-aid-manage','sickness-review','staff-assessment-self','finance-personnel','family-behaviour','care-management','parent-meetings','notifications'
    ]::text[];
  end if;

  base := case m.role
    when 'vice_principal' then array['dashboard','students','results','reports','classes','subjects','attendance','timetable','assignments','lesson-notes','cbt','discipline','documents','announcements','calendar','first-aid-report','first-aid-manage','sickness-review','staff-assessment-self','family-behaviour','care-management','parent-meetings','notifications']
    when 'head_teacher' then array['dashboard','students','results','reports','classes','subjects','attendance','timetable','assignments','lesson-notes','documents','announcements','calendar','first-aid-report','first-aid-manage','sickness-review','staff-assessment-self','family-behaviour','care-management','parent-meetings','notifications']
    when 'counsellor' then array['dashboard','students','discipline','parents','family-behaviour','care-management','parent-meetings','announcements','notifications']
    when 'discipline_master' then array['dashboard','students','discipline','family-behaviour','care-management','notifications']
    when 'game_master' then array['dashboard','students','games','notifications']
    when 'receptionist' then array['dashboard','admissions','parents','announcements','calendar','notifications']
    when 'administrator' then array['dashboard','students','results','reports','finance','classes','subjects','attendance','timetable','assignments','admissions','cbt','library','staff','parents','transport','hostel','inventory','discipline','games','medical','documents','announcements','operations','roles','branding','payroll','calendar','lesson-notes','leave','promotions','games','first-aid-report','first-aid-manage','sickness-review','staff-assessment-self','family-behaviour','care-management','parent-meetings','notifications']
    when 'bursar' then array['dashboard','finance','students','notifications']
    when 'accountant' then array['dashboard','finance','students','reports','notifications']
    when 'teacher' then array['reports','discipline','dashboard','results','attendance','assignments','subjects','timetable','lesson-notes','announcements','cbt','first-aid-report','notifications']
    when 'class_teacher' then array['reports','discipline','dashboard','students','results','attendance','assignments','subjects','timetable','lesson-notes','announcements','first-aid-report','parent-meetings','notifications']
    when 'exam_officer' then array['dashboard','results','reports','cbt','students','classes','subjects','documents','notifications']
    when 'registrar' then array['dashboard','students','classes','parents','admissions','documents','notifications']
    when 'admissions_officer' then array['dashboard','admissions','students','documents','notifications']
    when 'librarian' then array['dashboard','library','students','notifications']
    when 'nurse' then array['dashboard','medical','students','first-aid-report','first-aid-manage','sickness-review','care-management','notifications']
    when 'hostel_manager' then array['dashboard','hostel','students','notifications']
    when 'transport_manager' then array['dashboard','transport','students','notifications']
    when 'inventory_officer' then array['dashboard','inventory','notifications']
    when 'hr_officer' then array['dashboard','staff','leave','payroll','notifications']
    when 'it_admin' then array['dashboard','roles','branding','operations','notifications']
    else array['dashboard','notifications']
  end;

  base := array_append(base,'staff-assessment-self');
  if private.schoolpro_finance_user_can(p_school,'view_finance') then
    base := array_append(base,'finance-personnel');
  end if;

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

drop policy if exists "SchoolPro staff assessments own or HR read" on public.schoolpro_staff_assessments;
create policy "SchoolPro staff assessments own or HR read" on public.schoolpro_staff_assessments
 for select to authenticated using(
  (private.schoolpro_module_allowed(school_id,'staff')
   or private.schoolpro_module_allowed(school_id,'staff-assessment-self'))
  and (
   exists(select 1 from public.schoolpro_members m
    where m.id=schoolpro_staff_assessments.member_id
     and m.school_id=schoolpro_staff_assessments.school_id
     and m.user_id=auth.uid())
   or private.has_school_access(school_id,array['proprietor','administrator','hr_officer']::public.school_member_role[])
  )
 );

drop policy if exists "SchoolPro staff assessment events own or HR read" on public.schoolpro_staff_assessment_events;
create policy "SchoolPro staff assessment events own or HR read" on public.schoolpro_staff_assessment_events
 for select to authenticated using(
  (private.schoolpro_module_allowed(school_id,'staff')
   or private.schoolpro_module_allowed(school_id,'staff-assessment-self'))
  and exists(
   select 1 from public.schoolpro_staff_assessments a
   join public.schoolpro_members m on m.id=a.member_id and m.school_id=a.school_id
   where a.id=schoolpro_staff_assessment_events.assessment_id
    and a.school_id=schoolpro_staff_assessment_events.school_id
    and (m.user_id=auth.uid()
     or private.has_school_access(a.school_id,array['proprietor','administrator','hr_officer']::public.school_member_role[]))
  )
 );


drop policy if exists "school staff manage parent meetings" on public.schoolpro_parent_meeting_requests;
create policy "school staff manage parent meetings" on public.schoolpro_parent_meeting_requests
 for all to authenticated using(
  coalesce(private.is_active_account(),false)
  and (private.schoolpro_module_allowed(school_id,'parents')
       or private.schoolpro_module_allowed(school_id,'parent-meetings'))
 ) with check(
  coalesce(private.is_active_account(),false)
  and (private.schoolpro_module_allowed(school_id,'parents')
       or private.schoolpro_module_allowed(school_id,'parent-meetings'))
 );
