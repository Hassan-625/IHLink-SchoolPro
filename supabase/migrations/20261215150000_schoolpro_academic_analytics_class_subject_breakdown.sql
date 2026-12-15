-- Add a class/arm-by-subject aggregate to SchoolPro Academic Analytics.
-- This intentionally returns aggregate metrics only; no student identifiers or marks.
create or replace function private.schoolpro_school_academic_class_subject_analytics(
  p_school uuid,
  p_term text,
  p_session text
)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $function$
declare
  output jsonb;
begin
  if auth.uid() is null or not private.schoolpro_can_issue_transcript(p_school) then
    raise exception 'Not authorized to view school-wide academic analytics';
  end if;

  if p_school is null or nullif(trim(p_term), '') is null or nullif(trim(p_session), '') is null then
    raise exception 'Select a school, term and academic session';
  end if;

  with roster as (
    select
      s.id as student_id,
      coalesce(history.class_id, s.class_id) as class_id
    from public.schoolpro_students s
    left join lateral (
      select h.class_id
      from public.schoolpro_enrollment_history h
      where h.school_id = s.school_id
        and h.student_id = s.id
        and h.session = trim(p_session)
      order by h.created_at desc
      limit 1
    ) history on true
    join public.schoolpro_classes scoped_class
      on scoped_class.id = coalesce(history.class_id, s.class_id)
     and scoped_class.school_id = s.school_id
    where s.school_id = p_school
      and (
        history.class_id is not null
        or (
          s.status = 'active'
          and not exists (
            select 1
            from public.schoolpro_enrollment_history h
            where h.school_id = s.school_id
              and h.student_id = s.id
              and h.session = trim(p_session)
          )
        )
      )
  ),
  official_marks as (
    select
      roster.class_id,
      marks.student_id,
      marks.subject_id,
      marks.total_score
    from public.schoolpro_results marks
    join roster on roster.student_id = marks.student_id
    where marks.school_id = p_school
      and marks.term = trim(p_term)
      and marks.session = trim(p_session)
      and marks.status::text = 'published'
      and marks.locked is true
  ),
  metrics as (
    select
      classes.id as class_id,
      classes.name as class_name,
      classes.level,
      classes.arm,
      subjects.id as subject_id,
      subjects.name as subject_name,
      count(distinct marks.student_id) filter (where marks.total_score is not null)::integer as assessed_students,
      count(marks.total_score)::integer as published_records,
      avg(marks.total_score)::numeric as average_score,
      max(marks.total_score)::numeric as highest_score,
      min(marks.total_score)::numeric as lowest_score
    from official_marks marks
    join public.schoolpro_classes classes
      on classes.id = marks.class_id
     and classes.school_id = p_school
    join public.schoolpro_subjects subjects
      on subjects.id = marks.subject_id
     and subjects.school_id = p_school
    group by classes.id, classes.name, classes.level, classes.arm, subjects.id, subjects.name
  )
  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'classId', metrics.class_id,
        'className', metrics.class_name,
        'level', metrics.level,
        'arm', metrics.arm,
        'subjectId', metrics.subject_id,
        'subjectName', metrics.subject_name,
        'assessedStudents', metrics.assessed_students,
        'publishedRecords', metrics.published_records,
        'averageScore', metrics.average_score,
        'highestScore', metrics.highest_score,
        'lowestScore', metrics.lowest_score
      )
      order by metrics.level, metrics.class_name, metrics.arm, metrics.subject_name
    ),
    '[]'::jsonb
  )
  into output
  from metrics;

  return output;
end;
$function$;

create or replace function public.schoolpro_school_academic_class_subject_analytics(
  p_school uuid,
  p_term text,
  p_session text
)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $function$
  select private.schoolpro_school_academic_class_subject_analytics(p_school, p_term, p_session)
$function$;

revoke all on function private.schoolpro_school_academic_class_subject_analytics(uuid, text, text) from public, anon, authenticated;
revoke all on function public.schoolpro_school_academic_class_subject_analytics(uuid, text, text) from public, anon;
grant execute on function private.schoolpro_school_academic_class_subject_analytics(uuid, text, text) to service_role;
grant execute on function public.schoolpro_school_academic_class_subject_analytics(uuid, text, text) to authenticated, service_role;
