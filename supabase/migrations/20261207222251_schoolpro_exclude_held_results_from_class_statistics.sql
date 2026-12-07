-- Exclude classmates whose published result output is currently held from report statistics and ranking.
-- The target student's access is checked by the existing report access gates; this applies the same
-- per-student, per-term gate to every peer included in class aggregates.

do $migration$
declare
  v_definition text;
  v_needle text;
  v_replacement text;
begin
  v_definition := pg_get_functiondef('private.schoolpro_subject_statistics(uuid,text,text)'::regprocedure);
  v_needle := $needle$and r.session=trim(p_session) and r.status='published' and r.locked and r.term=any(terms[1:idx])$needle$;
  if position(v_needle in v_definition)=0 then
    raise exception 'Could not locate the expected class_marks filter in schoolpro_subject_statistics';
  end if;
  v_replacement := v_needle || E'\n   and public.schoolpro_can_view_result_output(s.id,r.term,r.session)';
  v_definition := replace(v_definition,v_needle,v_replacement);
  execute v_definition;

  v_definition := pg_get_functiondef('public.schoolpro_result_class_rank(uuid,text,text)'::regprocedure);
  v_needle := $needle$and r.status='published'::public.schoolpro_result_status and r.locked=true$needle$;
  if position(v_needle in v_definition)=0 then
    raise exception 'Could not locate the expected published/locked filter in schoolpro_result_class_rank';
  end if;
  v_replacement := v_needle || E'\n   and public.schoolpro_can_view_result_output(s.id,r.term,r.session)';
  v_definition := replace(v_definition,v_needle,v_replacement);
  execute v_definition;
end
$migration$;
