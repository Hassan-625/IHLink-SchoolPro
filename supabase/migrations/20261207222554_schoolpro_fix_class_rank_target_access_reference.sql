-- Use the requested student ID in the student/guardian access check.
-- The class aggregate below has its own student alias and retains the per-classmate gate.

do $fix$
declare
  v_definition text;
  v_old text;
  v_new text;
begin
  v_definition := pg_get_functiondef('public.schoolpro_result_class_rank(uuid,text,text)'::regprocedure);
  v_old := $old$and public.schoolpro_can_view_result_output(s.id,r.term,r.session)) then$old$;
  if position(v_old in v_definition)=0 then
    raise exception 'Expected student/guardian result-access condition not found';
  end if;
  v_new := $new$and public.schoolpro_can_view_result_output(p_student_id,r.term,r.session)) then$new$;
  v_definition := replace(v_definition,v_old,v_new);
  execute v_definition;
end
$fix$;
