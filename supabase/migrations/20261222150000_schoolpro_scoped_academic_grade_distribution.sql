-- Aggregate grade-band counts for the selected Analytics scope; no student identities or marks are returned.
create or replace function private.schoolpro_school_academic_grade_distribution(
  p_school uuid,p_term text,p_session text,p_section text default 'all',p_arm text default 'all',p_class uuid default null
) returns jsonb language plpgsql stable security definer set search_path = '' as $function$
declare output jsonb;
begin
  if auth.uid() is null or not private.schoolpro_can_issue_transcript(p_school) then
    raise exception 'Not authorized to view school-wide academic analytics';
  end if;
  if p_school is null or nullif(trim(p_term),'') is null or nullif(trim(p_session),'') is null then
    raise exception 'Select a school, term and academic session';
  end if;
  with roster as (
    select s.id student_id,coalesce(history.class_id,s.class_id) class_id
    from public.schoolpro_students s
    left join lateral (
      select h.class_id from public.schoolpro_enrollment_history h
      where h.school_id=s.school_id and h.student_id=s.id and h.session=trim(p_session)
      order by h.created_at desc limit 1
    ) history on true
    join public.schoolpro_classes scoped_class on scoped_class.id=coalesce(history.class_id,s.class_id) and scoped_class.school_id=s.school_id
    where s.school_id=p_school and (
      history.class_id is not null or (
        s.status='active' and not exists(
          select 1 from public.schoolpro_enrollment_history h
          where h.school_id=s.school_id and h.student_id=s.id and h.session=trim(p_session)
        )
      )
    )
    and (coalesce(trim(p_section),'all')='all' or coalesce(scoped_class.level,'Unassigned')=trim(p_section))
    and (coalesce(trim(p_arm),'all')='all' or coalesce(scoped_class.arm,'Unassigned')=trim(p_arm))
    and (p_class is null or scoped_class.id=p_class)
  ), official_marks as (
    select r.student_id,result.total_score
    from public.schoolpro_results result join roster r on r.student_id=result.student_id
    where result.school_id=p_school and result.term=trim(p_term) and result.session=trim(p_session)
      and result.status::text='published' and result.locked is true and result.total_score is not null
  ), student_totals as (
    select student_id,avg(total_score)::numeric average_score from official_marks group by student_id
  ), student_grades as (
    select totals.student_id,grade.label grade_label from student_totals totals
    left join lateral (
      select g.label from public.schoolpro_grade_scale g
      where g.school_id=p_school and g.is_active=true
        and totals.average_score>=g.min_score and totals.average_score<=g.max_score
      order by g.position,g.min_score desc limit 1
    ) grade on true
  ), grade_metrics as (
    select grade.label,grade.remark,grade.min_score,grade.max_score,grade.position,
      count(student_grades.student_id)::integer student_count
    from public.schoolpro_grade_scale grade
    left join student_grades on student_grades.grade_label=grade.label
    where grade.school_id=p_school and grade.is_active=true
    group by grade.id,grade.label,grade.remark,grade.min_score,grade.max_score,grade.position
  )
  select coalesce(jsonb_agg(jsonb_build_object(
    'label',label,'remark',remark,'minScore',min_score,'maxScore',max_score,'studentCount',student_count
  ) order by position,min_score desc),'[]'::jsonb) into output from grade_metrics;
  return output;
end;
$function$;
revoke all on function private.schoolpro_school_academic_grade_distribution(uuid,text,text,text,text,uuid) from public,anon,authenticated;
create or replace function public.schoolpro_school_academic_grade_distribution(
  p_school uuid,p_term text,p_session text,p_section text default 'all',p_arm text default 'all',p_class uuid default null
) returns jsonb language sql stable security definer set search_path = '' as $function$
  select private.schoolpro_school_academic_grade_distribution(p_school,p_term,p_session,p_section,p_arm,p_class)
$function$;
revoke all on function public.schoolpro_school_academic_grade_distribution(uuid,text,text,text,text,uuid) from public,anon;
grant execute on function public.schoolpro_school_academic_grade_distribution(uuid,text,text,text,text,uuid) to authenticated;
