-- Re-enrol a previously withdrawn/transferred student without creating a duplicate identity.
-- The original admission number and all historical academic records remain attached to the same student.
create or replace function public.schoolpro_return_student(
  p_student uuid,
  p_class uuid,
  p_session text
) returns void
language plpgsql
security definer
set search_path=''
as $$
declare
  s public.schoolpro_students;
  c public.schoolpro_classes;
begin
  select * into s
  from public.schoolpro_students
  where id=p_student
  for update;

  if s.id is null
     or not private.schoolpro_module_allowed(s.school_id,'students')
     or not private.schoolpro_module_allowed(s.school_id,'promotions') then
    raise exception 'School management permission required';
  end if;

  if s.status<>'withdrawn' or s.transferred_out_at is null then
    raise exception 'Only a previously transferred or withdrawn student can be re-enrolled';
  end if;

  if p_session is null
     or p_session !~ '^[0-9]{4}/[0-9]{4}$'
     or split_part(p_session,'/',2)::int<>split_part(p_session,'/',1)::int+1 then
    raise exception 'Choose a valid academic session';
  end if;

  select * into c
  from public.schoolpro_classes
  where id=p_class and school_id=s.school_id and archived_at is null;

  if c.id is null then
    raise exception 'Choose an active class belonging to this school';
  end if;

  update public.schoolpro_students
  set status='active',
      class_id=c.id,
      class_name=concat_ws(' ',c.name,nullif(c.arm,'')),
      enrollment_session=p_session,
      transferred_out_at=null,
      transfer_destination=null,
      transfer_reason=null
  where id=s.id and school_id=s.school_id;

  insert into public.schoolpro_enrollment_history(
    school_id,student_id,session,class_id,class_name,arm,section,status
  ) values (
    s.school_id,s.id,p_session,c.id,c.name,coalesce(c.arm,''),coalesce(c.level,'unassigned'),'active'
  )
  on conflict(school_id,student_id,session)
  do update set
    class_id=excluded.class_id,
    class_name=excluded.class_name,
    arm=excluded.arm,
    section=excluded.section,
    status='active';

  insert into public.schoolpro_audit_logs(
    school_id,actor_id,action,entity_type,entity_id,metadata
  ) values (
    s.school_id,auth.uid(),'Student re-enrolled','student',s.id,
    jsonb_build_object(
      'admission_number',s.admission_number,
      'session',p_session,
      'class_id',c.id,
      'class_name',concat_ws(' ',c.name,nullif(c.arm,''))
    )
  );
end;
$$;

revoke all on function public.schoolpro_return_student(uuid,uuid,text) from public,anon;
grant execute on function public.schoolpro_return_student(uuid,uuid,text) to authenticated;
