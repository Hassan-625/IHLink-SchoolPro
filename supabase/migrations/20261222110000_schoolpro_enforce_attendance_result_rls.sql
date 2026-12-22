-- Family result rows must pass the term-specific result-access gate.
-- Keep the cached reader lookup for staff only; family access is handled by
-- the Result access gate policy, which evaluates attendance and finance holds.

create or replace function private.schoolpro_cached_result_reader_keys()
returns jsonb
language sql
stable
security definer
set search_path=''
as $function$
select coalesce(jsonb_object_agg(key,true),'{}'::jsonb)
from (
  select s.id::text||'|'||a.subject_id::text||'|'||a.session as key
  from public.schoolpro_subject_assignments a
  join public.schoolpro_members m
    on m.id=a.teacher_member_id and m.school_id=a.school_id
  join public.schoolpro_students s on s.school_id=a.school_id
  left join public.schoolpro_enrollment_history e
    on e.student_id=s.id and e.school_id=s.school_id and e.session=a.session
  where coalesce(e.class_id,s.class_id)=a.class_id
    and s.status in('active','graduated')
    and m.user_id=(select auth.uid())
    and m.role in('teacher','class_teacher')

  union

  select s.id::text||'|*|'||coalesce(e.session,'*') as key
  from public.schoolpro_students s
  left join public.schoolpro_enrollment_history e
    on e.student_id=s.id and e.school_id=s.school_id
  join public.schoolpro_classes c
    on c.id=coalesce(e.class_id,s.class_id) and c.school_id=s.school_id
  join public.schoolpro_members m
    on m.id=c.form_teacher_id and m.school_id=c.school_id
  where m.user_id=(select auth.uid())
    and m.role in('teacher','class_teacher')
) permitted
where (select auth.uid()) is not null
  and (select private.is_active_account());
$function$;

revoke all on function private.schoolpro_cached_result_reader_keys() from public,anon;
grant execute on function private.schoolpro_cached_result_reader_keys() to authenticated,service_role;

create or replace function private.schoolpro_can_read_result(
  p_school uuid,
  p_student uuid,
  p_subject uuid,
  p_session text
)
returns boolean
language plpgsql
stable
security definer
set search_path=''
as $function$
declare
  v_class uuid;
begin
  if auth.uid() is null
     or not private.is_active_account()
     or not private.schoolpro_operationally_active(p_school)
     or not private.schoolpro_can_read_student(p_student) then
    return false;
  end if;

  -- Family accounts are intentionally excluded here. Their access is
  -- controlled by the term-aware Result access gate RLS policy.
  select h.class_id into v_class
  from public.schoolpro_enrollment_history h
  where h.school_id=p_school
    and h.student_id=p_student
    and h.session=trim(p_session)
  order by h.created_at desc
  limit 1;

  if not found then
    select s.class_id into v_class
    from public.schoolpro_students s
    where s.school_id=p_school and s.id=p_student;
  end if;

  if v_class is null then return false; end if;
  if private.schoolpro_can_review_class(p_school,v_class) then return true; end if;

  return exists(
    select 1
    from public.schoolpro_members m
    join public.schoolpro_subject_assignments a
      on a.school_id=m.school_id and a.teacher_member_id=m.id
    where m.school_id=p_school
      and m.user_id=auth.uid()
      and m.status='active'
      and m.role::text in ('teacher','class_teacher')
      and a.class_id=v_class
      and a.subject_id=p_subject
      and a.session=trim(p_session)
      and a.ended_at is null
  );
end
$function$;

revoke all on function private.schoolpro_can_read_result(uuid,uuid,uuid,text) from public,anon;
grant execute on function private.schoolpro_can_read_result(uuid,uuid,uuid,text) to authenticated,service_role;
