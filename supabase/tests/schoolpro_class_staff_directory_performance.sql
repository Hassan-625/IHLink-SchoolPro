-- Staff directory performance/security contract.
-- Run after applying the candidate migration on a disposable database.
begin;
do $test$
declare v_source text;
begin
  select pg_get_functiondef('private.schoolpro_class_staff_directory(uuid)'::regprocedure)
    into v_source;
  if position('readable_classes as materialized' in lower(v_source))=0
     or position('related_staff as materialized' in lower(v_source))=0 then
    raise exception 'Staff directory must materialize readable classes and related staff';
  end if;
  if position('private.schoolpro_can_read_class(c.id)' in v_source)=0
     or position('caller.role in' in v_source)=0
     or position('class_teacher' in v_source)=0
     or position('m.status=''active''' in v_source)=0
     or position('private.schoolpro_operationally_active(p_school)' in v_source)=0 then
    raise exception 'Staff directory lost active class-capable membership or active-state checks';
  end if;
  if not exists (
    select 1 from pg_indexes
    where schemaname='public'
      and indexname='schoolpro_subject_assignments_active_class_staff_idx'
  ) then
    raise exception 'Active class/staff lookup index is missing';
  end if;
end
$test$;
rollback;
