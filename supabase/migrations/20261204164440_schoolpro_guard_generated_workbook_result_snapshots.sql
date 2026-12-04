do $migration$
declare
  v_definition text;
  v_anchor text;
  v_guard text;
begin
  v_definition := pg_get_functiondef(to_regprocedure(
    'public.schoolpro_create_class_result_batch(uuid,uuid,text,text,uuid,uuid,timestamp with time zone,jsonb,jsonb,jsonb,jsonb)'
  ));
  if v_definition is null then raise exception 'schoolpro_create_class_result_batch was not found'; end if;
  v_anchor := $anchor$  v_storage_path:=p_school::text||'/'||p_class::text||'/'||v_batch_id::text||'/workbook.xlsx';$anchor$;
  v_guard := $guard$
  -- Require an exact snapshot of the current, complete, published and locked class result matrix.
  if jsonb_typeof(p_formula_calculation_snapshot->'resultSnapshot') is distinct from 'array'
     or p_formula_calculation_snapshot->'resultSnapshot' is distinct from (
       select coalesce(jsonb_agg(jsonb_build_object(
         'student_id',r.student_id,'subject_id',r.subject_id,'ca_score',r.ca_score,
         'exam_score',r.exam_score,'total_score',r.total_score,'status',r.status,
         'locked',r.locked,'assessment_scheme_id',r.assessment_scheme_id,
         'assessment_scores',r.assessment_scores
       ) order by r.student_id,r.subject_id),'[]'::jsonb)
       from public.schoolpro_results r
       where r.school_id=p_school
         and r.student_id in (select (x->>'student_id')::uuid from jsonb_array_elements(p_students) x)
         and r.term=trim(p_term) and r.session=trim(p_session)
     ) then
    raise exception 'The result scores changed after preview. Regenerate the complete class workbook before saving the batch.';
  end if;
  if exists (
    select 1 from jsonb_array_elements(p_students) x
    cross join public.schoolpro_subject_assignments a
    left join public.schoolpro_results r on r.school_id=p_school
      and r.student_id=(x->>'student_id')::uuid and r.subject_id=a.subject_id
      and r.term=trim(p_term) and r.session=trim(p_session)
    where a.school_id=p_school and a.class_id=p_class
      and a.session=trim(p_session) and a.ended_at is null
      and (r.id is null or r.status<>'published' or not coalesce(r.locked,false)
           or not private.schoolpro_result_assessment_complete(r.id))
  ) then
    raise exception 'Every student must have a complete, published and locked result for every allocated class subject before a class batch can be saved.';
  end if;
$guard$;
  if position(v_anchor in v_definition)=0 then raise exception 'Could not locate class-batch creation insertion point'; end if;
  v_definition := replace(v_definition,v_anchor,v_guard||E'\n'||v_anchor);
  execute v_definition;

  v_definition := pg_get_functiondef(to_regprocedure(
    'public.schoolpro_record_generated_result_output(uuid,uuid,uuid,text,text,text,uuid,uuid,timestamp with time zone,jsonb,jsonb,jsonb)'
  ));
  if v_definition is null then raise exception 'schoolpro_record_generated_result_output was not found'; end if;
  v_anchor := $anchor$  if not exists(
    select 1 from storage.objects o
    where o.bucket_id='schoolpro-result-outputs' and o.name=p_storage_path
  ) then$anchor$;
  v_guard := $guard$
  -- Refuse a stale individual workbook even if the results have since been republished.
  if jsonb_typeof(p_formula_calculation_snapshot->'resultSnapshot') is distinct from 'array'
     or p_formula_calculation_snapshot->'resultSnapshot' is distinct from (
       select coalesce(jsonb_agg(jsonb_build_object(
         'student_id',r.student_id,'subject_id',r.subject_id,'ca_score',r.ca_score,
         'exam_score',r.exam_score,'total_score',r.total_score,'status',r.status,
         'locked',r.locked,'assessment_scheme_id',r.assessment_scheme_id,
         'assessment_scores',r.assessment_scores
       ) order by r.subject_id),'[]'::jsonb)
       from public.schoolpro_results r
       where r.school_id=p_school and r.student_id=p_student
         and r.term=trim(p_term) and r.session=trim(p_session)
     ) then
    raise exception 'The student result changed after preview. Regenerate and review the workbook before finalizing it.';
  end if;
  if exists (
    select 1 from public.schoolpro_subject_assignments a
    left join public.schoolpro_results r on r.school_id=p_school and r.student_id=p_student
      and r.subject_id=a.subject_id and r.term=trim(p_term) and r.session=trim(p_session)
    where a.school_id=p_school and a.class_id=p_class
      and a.session=trim(p_session) and a.ended_at is null
      and (r.id is null or r.status<>'published' or not coalesce(r.locked,false)
           or not private.schoolpro_result_assessment_complete(r.id))
  ) then
    raise exception 'Every allocated subject must have a complete, published and locked result before the official workbook can be recorded.';
  end if;
$guard$;
  if position(v_anchor in v_definition)=0 then raise exception 'Could not locate individual output insertion point'; end if;
  v_definition := replace(v_definition,v_anchor,v_guard||E'\n'||v_anchor);
  execute v_definition;
end
$migration$;
