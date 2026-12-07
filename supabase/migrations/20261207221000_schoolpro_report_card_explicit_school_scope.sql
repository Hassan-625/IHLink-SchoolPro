create or replace function public.schoolpro_printable_result(p_student uuid,p_term text,p_session text)
returns setof public.schoolpro_results
language plpgsql
stable
set search_path=''
as $function$
declare
  v_allowed boolean;
  v_school uuid;
begin
  if auth.uid() is null then raise exception 'Authentication required'; end if;
  if nullif(trim(p_term),'') is null or nullif(trim(p_session),'') is null then raise exception 'Choose a term and session first'; end if;
  select s.school_id into v_school from public.schoolpro_students s where s.id=p_student;
  if v_school is null then raise exception 'Student not found'; end if;
  select a.allowed into v_allowed from public.schoolpro_result_access(p_student,trim(p_term),trim(p_session)) a limit 1;
  if not coalesce(v_allowed,false) then raise exception 'Result output is not available'; end if;
  return query
  select r.* from public.schoolpro_results r
  where r.school_id=v_school and r.student_id=p_student and r.term=trim(p_term)
    and r.session=trim(p_session) and r.status='published' and r.locked=true
  order by r.created_at,r.id;
end
$function$;

create or replace function private.schoolpro_report_details(p_student uuid,p_term text,p_session text)
returns jsonb
language plpgsql
stable
security definer
set search_path=''
as $function$
declare
  s public.schoolpro_students;
  ts public.schoolpro_result_term_settings;
  count_results integer;
  result jsonb;
begin
  if auth.uid() is null then raise exception 'Authentication required'; end if;
  select count(*) into count_results from public.schoolpro_printable_result(p_student,p_term,p_session);
  if count_results=0 then raise exception 'No published results available'; end if;
  select * into s from public.schoolpro_students where id=p_student;
  if s.id is null then raise exception 'Student not found'; end if;
  select * into ts from public.schoolpro_result_term_settings
    where school_id=s.school_id and term=trim(p_term) and session=trim(p_session);

  select jsonb_build_object(
    'class_name',coalesce(
      (select concat_ws(' ',e.class_name,nullif(e.arm,'')) from public.schoolpro_enrollment_history e
       where e.student_id=s.id and e.school_id=s.school_id and e.session=trim(p_session)),s.class_name),
    'subject_names',(
      select jsonb_object_agg(sub.id,sub.name) from public.schoolpro_subjects sub
      join public.schoolpro_results rr on rr.subject_id=sub.id and rr.school_id=s.school_id
        and rr.student_id=s.id and rr.school_id=sub.school_id
      where rr.student_id=s.id and rr.school_id=s.school_id and rr.term=trim(p_term)
        and rr.session=trim(p_session) and rr.status='published' and rr.locked=true
    ),
    'settings',coalesce(to_jsonb(ts),'{}'::jsonb)||jsonb_build_object(
      'next_term_begins',(select next_term.term_start_date from public.schoolpro_result_term_settings next_term
       where next_term.school_id=s.school_id and next_term.term_start_date is not null
       and next_term.term_start_date>coalesce(ts.term_end_date,ts.term_start_date)
       order by next_term.term_start_date asc limit 1)),
    'gender',s.gender,'date_of_birth',s.date_of_birth,'photo_storage_path',s.photo_storage_path,
    'domains',coalesce((
      select jsonb_agg(jsonb_build_object('type',d.domain_type,'name',d.name,
        'rating',coalesce(r.rating_label,r.rating::text)) order by d.domain_type,d.position)
      from public.schoolpro_result_domain_definitions d
      left join public.schoolpro_result_domain_ratings r on r.definition_id=d.id
        and r.school_id=s.school_id and r.student_id=s.id and r.term=trim(p_term) and r.session=trim(p_session)
      where d.school_id=s.school_id and d.is_active),'[]'::jsonb),
    'rating_scale',coalesce((select jsonb_agg(jsonb_build_object('rating',rating,'description',description) order by position)
      from public.schoolpro_result_rating_scale where school_id=s.school_id),'[]'::jsonb),
    'grade_scale',coalesce((select jsonb_agg(jsonb_build_object('label',label,'min_score',min_score,
      'max_score',max_score,'remark',remark,'overall_remark',overall_remark) order by position)
      from public.schoolpro_grade_scale where school_id=s.school_id and is_active),'[]'::jsonb),
    'attendance',case when ts.term_start_date is not null and ts.term_end_date is not null then (
      select jsonb_build_object('present',count(*) filter(where status::text='present'),
        'absent',count(*) filter(where status::text='absent'),
        'leave',count(*) filter(where status::text in('leave','excused')),'recorded',count(*))
      from public.schoolpro_attendance where school_id=s.school_id and student_id=s.id
        and attendance_date between ts.term_start_date and ts.term_end_date) else null end,
    'rank',(select to_jsonb(r) from public.schoolpro_result_class_rank(s.id,p_term,p_session) r limit 1),
    'logo_storage_path',(select logo_storage_path from public.schoolpro_result_templates where school_id=s.school_id limit 1)
  ) into result;
  return result;
end
$function$;
