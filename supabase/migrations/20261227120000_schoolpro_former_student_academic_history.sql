-- Read-only internal academic history for authorized former-student records.
-- Never expose draft/unlocked results or periods currently held by the school.
create or replace function private.schoolpro_former_student_academic_history(p_student uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path=''
as $function$
declare
  s public.schoolpro_students;
  payload jsonb;
begin
  if auth.uid() is null or not private.is_active_account() then
    raise exception 'Authentication required';
  end if;

  select * into s
  from public.schoolpro_students
  where id=p_student;

  if s.id is null
     or s.status not in ('graduated','withdrawn')
     or not private.schoolpro_operationally_active(s.school_id)
     or not private.schoolpro_can_issue_transcript(s.school_id) then
    raise exception 'Former-student academic history is not available';
  end if;

  select coalesce(
    jsonb_agg(
      jsonb_build_object('session',sessions.session,'terms',sessions.terms)
      order by sessions.session desc
    ),
    '[]'::jsonb
  )
  into payload
  from (
    select term_rows.session,
      jsonb_agg(
        jsonb_build_object(
          'term',term_rows.term,
          'section',term_rows.section,
          'class_name',term_rows.class_name,
          'arm',term_rows.arm,
          'subjects',term_rows.subjects
        )
        order by case term_rows.term
          when 'First Term' then 1
          when 'Second Term' then 2
          when 'Third Term' then 3
          else 4 end
      ) as terms
    from (
      select r.session,r.term,
        e.section,
        coalesce(e.class_name,s.class_name) as class_name,
        e.arm,
        jsonb_agg(
          jsonb_build_object('subject',sub.name,'score',r.total_score)
          order by sub.name
        ) as subjects
      from public.schoolpro_results r
      join public.schoolpro_subjects sub
        on sub.id=r.subject_id and sub.school_id=s.school_id
      left join lateral (
        select eh.section,eh.class_name,eh.arm
        from public.schoolpro_enrollment_history eh
        where eh.school_id=s.school_id
          and eh.student_id=s.id
          and eh.session=r.session
        limit 1
      ) e on true
      cross join lateral private.schoolpro_result_access(s.id,r.term,r.session) access
      where r.school_id=s.school_id
        and r.student_id=s.id
        and r.status='published'
        and r.locked is true
        and coalesce(access.allowed,false)
      group by r.session,r.term,e.section,e.class_name,e.arm
    ) term_rows
    group by term_rows.session
  ) sessions;

  return payload;
end
$function$;

create or replace function public.schoolpro_former_student_academic_history(p_student uuid)
returns jsonb
language sql
stable
security invoker
set search_path=''
as $function$
  select private.schoolpro_former_student_academic_history(p_student)
$function$;

revoke all on function private.schoolpro_former_student_academic_history(uuid) from public,anon;
revoke all on function public.schoolpro_former_student_academic_history(uuid) from public,anon;
grant execute on function private.schoolpro_former_student_academic_history(uuid) to authenticated;
grant execute on function public.schoolpro_former_student_academic_history(uuid) to authenticated;
