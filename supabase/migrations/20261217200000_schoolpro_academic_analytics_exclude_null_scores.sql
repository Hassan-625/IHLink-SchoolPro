-- School-wide aggregate analytics for authorized academic leadership.
-- This RPC returns aggregate metrics only; it never returns student identities or marks.

create or replace function private.schoolpro_school_academic_analytics(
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
  pass_threshold numeric;
  grade_scale_configured boolean;
begin
  if auth.uid() is null or not private.schoolpro_can_issue_transcript(p_school) then
    raise exception 'Not authorized to view school-wide academic analytics';
  end if;

  if p_school is null or nullif(trim(p_term), '') is null or nullif(trim(p_session), '') is null then
    raise exception 'Select a school, term and academic session';
  end if;

  select count(*) > 0
    into grade_scale_configured
  from public.schoolpro_grade_scale g
  where g.school_id = p_school and g.is_active = true;

  -- The lowest active band is treated as the failing band. The next distinct
  -- minimum score is the configured pass threshold; no hard-coded grade scale.
  select min(score_floor)
    into pass_threshold
  from (
    select distinct g.min_score as score_floor
    from public.schoolpro_grade_scale g
    where g.school_id = p_school and g.is_active = true
    order by score_floor
    offset 1
  ) floors;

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
      r.student_id,
      r.class_id,
      result.subject_id,
      result.total_score
    from public.schoolpro_results result
    join roster r on r.student_id = result.student_id
    where result.school_id = p_school
      and result.term = trim(p_term)
      and result.session = trim(p_session)
      and result.status::text = 'published'
      and result.locked is true
      and result.total_score is not null
  ),
  student_totals as (
    select
      student_id,
      class_id,
      count(*)::integer as subject_count,
      avg(total_score)::numeric as average_score
    from official_marks
    group by student_id, class_id
  ),
  student_grades as (
    select
      totals.student_id,
      totals.class_id,
      totals.subject_count,
      totals.average_score,
      grade.label as grade_label,
      grade.remark as grade_remark
    from student_totals totals
    left join lateral (
      select g.label, g.remark
      from public.schoolpro_grade_scale g
      where g.school_id = p_school
        and g.is_active = true
        and totals.average_score >= g.min_score
        and totals.average_score <= g.max_score
      order by g.position, g.min_score desc
      limit 1
    ) grade on true
  ),
  class_metrics as (
    select
      c.id as class_id,
      c.name as class_name,
      c.arm,
      c.level,
      count(distinct roster.student_id)::integer as roster_count,
      count(distinct grades.student_id)::integer as assessed_count,
      coalesce(sum(grades.subject_count), 0)::integer as published_subject_records,
      avg(grades.average_score)::numeric as average_score,
      count(grades.student_id) filter (
        where pass_threshold is not null and grades.average_score >= pass_threshold
      )::integer as passed_count
    from public.schoolpro_classes c
    left join roster on roster.class_id = c.id
    left join student_grades grades on grades.student_id = roster.student_id
    where c.school_id = p_school
      and (c.archived_at is null or roster.student_id is not null)
    group by c.id, c.name, c.arm, c.level
  ),
  subject_metrics as (
    select
      subject.id as subject_id,
      subject.name as subject_name,
      count(distinct marks.student_id)::integer as assessed_students,
      count(marks.total_score)::integer as published_records,
      avg(marks.total_score)::numeric as average_score,
      max(marks.total_score)::numeric as highest_score,
      min(marks.total_score)::numeric as lowest_score,
      count(distinct marks.class_id)::integer as class_count
    from official_marks marks
    join public.schoolpro_subjects subject
      on subject.id = marks.subject_id
     and subject.school_id = p_school
    group by subject.id, subject.name
  ),
  grade_metrics as (
    select
      grade.label,
      grade.remark,
      grade.min_score,
      grade.max_score,
      grade.position,
      count(student_grades.student_id)::integer as student_count
    from public.schoolpro_grade_scale grade
    left join student_grades
      on student_grades.grade_label = grade.label
    where grade.school_id = p_school and grade.is_active = true
    group by grade.id, grade.label, grade.remark, grade.min_score, grade.max_score, grade.position
  ),
  summary as (
    select
      (select count(*) from roster)::integer as roster_students,
      (select count(*) from student_grades)::integer as assessed_students,
      (select count(*) from official_marks)::integer as published_subject_records,
      (select avg(average_score) from student_grades)::numeric as school_average,
      (select count(*) from student_grades where pass_threshold is not null and average_score >= pass_threshold)::integer as passed_students,
      (select count(*) from public.schoolpro_classes c where c.school_id = p_school and (c.archived_at is null or exists(select 1 from roster r where r.class_id=c.id)))::integer as class_count
  )
  select jsonb_build_object(
    'schoolId', p_school,
    'term', trim(p_term),
    'session', trim(p_session),
    'gradeScaleConfigured', grade_scale_configured,
    'passThreshold', pass_threshold,
    'summary', jsonb_build_object(
      'rosterStudents', summary.roster_students,
      'assessedStudents', summary.assessed_students,
      'publishedSubjectRecords', summary.published_subject_records,
      'schoolAverage', summary.school_average,
      'passedStudents', summary.passed_students,
      'passRate', case when summary.assessed_students > 0 and pass_threshold is not null
        then round(summary.passed_students::numeric / summary.assessed_students * 100, 2)
        else null end,
      'classCount', summary.class_count
    ),
    'classes', coalesce((
      select jsonb_agg(jsonb_build_object(
        'classId', class_metrics.class_id,
        'className', class_metrics.class_name,
        'arm', class_metrics.arm,
        'level', class_metrics.level,
        'rosterCount', class_metrics.roster_count,
        'assessedCount', class_metrics.assessed_count,
        'publishedSubjectRecords', class_metrics.published_subject_records,
        'averageScore', class_metrics.average_score,
        'passedCount', class_metrics.passed_count,
        'passRate', case when class_metrics.assessed_count > 0 and pass_threshold is not null
          then round(class_metrics.passed_count::numeric / class_metrics.assessed_count * 100, 2)
          else null end
      ) order by class_metrics.level, class_metrics.class_name, class_metrics.arm)
      from class_metrics
    ), '[]'::jsonb),
    'subjects', coalesce((
      select jsonb_agg(jsonb_build_object(
        'subjectId', subject_metrics.subject_id,
        'subjectName', subject_metrics.subject_name,
        'assessedStudents', subject_metrics.assessed_students,
        'publishedRecords', subject_metrics.published_records,
        'averageScore', subject_metrics.average_score,
        'highestScore', subject_metrics.highest_score,
        'lowestScore', subject_metrics.lowest_score,
        'classCount', subject_metrics.class_count
      ) order by subject_metrics.average_score desc nulls last, subject_metrics.subject_name)
      from subject_metrics
    ), '[]'::jsonb),
    'gradeDistribution', coalesce((
      select jsonb_agg(jsonb_build_object(
        'label', grade_metrics.label,
        'remark', grade_metrics.remark,
        'minScore', grade_metrics.min_score,
        'maxScore', grade_metrics.max_score,
        'studentCount', grade_metrics.student_count
      ) order by grade_metrics.position, grade_metrics.min_score desc)
      from grade_metrics
    ), '[]'::jsonb)
  )
  into output
  from summary;

  return output;
end;
$function$;

revoke all on function private.schoolpro_school_academic_analytics(uuid,text,text) from public, anon, authenticated;

create or replace function public.schoolpro_school_academic_analytics(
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
  select private.schoolpro_school_academic_analytics(p_school, p_term, p_session)
$function$;

revoke all on function public.schoolpro_school_academic_analytics(uuid,text,text) from public, anon;
grant execute on function public.schoolpro_school_academic_analytics(uuid,text,text) to authenticated;
