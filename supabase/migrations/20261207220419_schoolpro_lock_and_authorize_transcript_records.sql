create or replace function private.schoolpro_issue_transcript(p_student uuid)
returns uuid
language plpgsql
security definer
set search_path=''
as $function$
declare
  s public.schoolpro_students;
  payload jsonb;
  v_id uuid:=gen_random_uuid();
begin
  select * into s
  from public.schoolpro_students
  where id=p_student
  for share;

  if s.id is null or not private.schoolpro_can_issue_transcript(s.school_id) then
    raise exception 'Only authorized school leadership or the examination officer can issue a transcript';
  end if;

  -- Lock the published rows while validating their finalisation state.
  perform 1
  from public.schoolpro_results r
  where r.school_id=s.school_id
    and r.student_id=s.id
    and r.status='published'
  for share;

  if exists (
    select 1
    from public.schoolpro_results r
    where r.school_id=s.school_id
      and r.student_id=s.id
      and r.status='published'
      and r.locked is not true
  ) then
    raise exception 'All published results must be finalised and locked before issuing a transcript';
  end if;

  if exists (
    select 1
    from (
      select distinct r.term,r.session
      from public.schoolpro_results r
      where r.school_id=s.school_id
        and r.student_id=s.id
        and r.status='published'
    ) periods
    cross join lateral private.schoolpro_result_access(s.id,periods.term,periods.session) access
    where not coalesce(access.allowed,false)
  ) then
    raise exception 'Transcript cannot be issued while result access is held by the school';
  end if;

  select jsonb_build_object(
    'student_name',concat_ws(' ',s.first_name,s.last_name),
    'admission_number',s.admission_number,
    'school_name',(select name from public.schoolpro_schools where id=s.school_id),
    'records',coalesce(
      jsonb_agg(
        jsonb_build_object(
          'session',r.session,
          'term',r.term,
          'subject',sub.name,
          'score',r.total_score,
          'class_name',coalesce(e.class_name,s.class_name),
          'arm',e.arm
        )
        order by r.session,
          case r.term when 'First Term' then 1 when 'Second Term' then 2 else 3 end,
          sub.name
      ),
      '[]'::jsonb
    )
  )
  into payload
  from public.schoolpro_results r
  join public.schoolpro_subjects sub
    on sub.id=r.subject_id and sub.school_id=s.school_id
  left join public.schoolpro_enrollment_history e
    on e.school_id=s.school_id and e.student_id=s.id and e.session=r.session
  where r.school_id=s.school_id
    and r.student_id=s.id
    and r.status='published'
    and r.locked is true;

  if jsonb_array_length(payload->'records')=0 then
    raise exception 'Publish and finalise the student results before issuing a transcript';
  end if;

  insert into public.schoolpro_transcript_issues(
    id,school_id,student_id,serial_number,snapshot,issued_by
  )
  values(
    v_id,s.school_id,s.id,'SP-T-'||upper(replace(v_id::text,'-','')),payload,auth.uid()
  );

  return v_id;
end
$function$;

revoke all on function private.schoolpro_issue_transcript(uuid) from public,anon;
grant execute on function private.schoolpro_issue_transcript(uuid) to authenticated;
