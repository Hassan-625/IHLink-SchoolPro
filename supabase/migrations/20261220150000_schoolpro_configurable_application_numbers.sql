-- Independent, school-configurable application references.
create table if not exists public.schoolpro_application_number_settings (
 school_id uuid primary key references public.schoolpro_schools(id) on delete cascade,
 number_template text not null default '{PREFIX}/{YYYY}/{SEQ}',
 sequence_width integer not null default 4 check (sequence_width between 1 and 12),
 next_sequence bigint not null default 1 check (next_sequence > 0),
 updated_by uuid,
 updated_at timestamptz not null default now(),
 constraint schoolpro_application_number_template_valid check (
  length(number_template) between 1 and 100
  and (length(number_template)-length(replace(number_template,'{SEQ}',''))) / 5 = 1
  and position('{' in replace(replace(replace(replace(number_template,'{PREFIX}',''),'{YYYY}',''),'{YY}',''),'{SEQ}','')) = 0
  and position('}' in replace(replace(replace(replace(number_template,'{PREFIX}',''),'{YYYY}',''),'{YY}',''),'{SEQ}','')) = 0
 )
);
alter table public.schoolpro_application_number_settings enable row level security;
grant select, insert, update on public.schoolpro_application_number_settings to authenticated;
drop policy if exists schoolpro_application_number_settings_read on public.schoolpro_application_number_settings;
create policy schoolpro_application_number_settings_read on public.schoolpro_application_number_settings
 for select to authenticated using (private.has_school_access(school_id,array['proprietor'::public.school_member_role,'administrator'::public.school_member_role]));
drop policy if exists schoolpro_application_number_settings_manage on public.schoolpro_application_number_settings;
create policy schoolpro_application_number_settings_manage on public.schoolpro_application_number_settings
 for all to authenticated using (private.has_school_access(school_id,array['proprietor'::public.school_member_role,'administrator'::public.school_member_role]))
 with check (private.has_school_access(school_id,array['proprietor'::public.school_member_role,'administrator'::public.school_member_role]));

alter table public.schoolpro_students add column if not exists application_number text;
create unique index if not exists schoolpro_students_application_number_uq
 on public.schoolpro_students(school_id,application_number)
 where application_number is not null and btrim(application_number)<>'';
update public.schoolpro_students s set application_number=a.application_number
 from public.schoolpro_admissions a
 where a.admitted_student_id=s.id and a.school_id=s.school_id
 and nullif(btrim(a.application_number),'') is not null and s.application_number is null;

create or replace function public.schoolpro_generate_application_number(p_school_id uuid)
returns text language plpgsql security definer set search_path=''
as $function$
declare
 v_settings public.schoolpro_application_number_settings;
 v_sequence bigint;
 v_prefix text;
 v_result text;
 v_existing_max bigint:=0;
begin
 if p_school_id is null then raise exception 'A school is required to generate an application number'; end if;
 select * into v_settings from public.schoolpro_application_number_settings where school_id=p_school_id;
 if not found then
  select coalesce(max(serial),0) into v_existing_max from (
   select ((regexp_match(application_number,'([0-9]+)$'))[1])::bigint serial
    from public.schoolpro_admissions where school_id=p_school_id and application_number ~ '[0-9]+$'
     and application_number !~ '^APP-[A-F0-9]{10}$'
     and length((regexp_match(application_number,'([0-9]+)$'))[1])<18
   union all
   select ((regexp_match(application_number,'([0-9]+)$'))[1])::bigint serial
    from public.schoolpro_students where school_id=p_school_id and application_number ~ '[0-9]+$'
     and length((regexp_match(application_number,'([0-9]+)$'))[1])<18
  ) existing_serials;
  insert into public.schoolpro_application_number_settings
   (school_id,number_template,sequence_width,next_sequence,updated_by,updated_at)
  values(p_school_id,'{PREFIX}/{YYYY}/{SEQ}',4,greatest(v_existing_max+1,1),auth.uid(),now())
  on conflict(school_id) do nothing;
 end if;
 select * into v_settings from public.schoolpro_application_number_settings where school_id=p_school_id for update;
 if not found then raise exception 'Application-number settings could not be initialized'; end if;
 v_sequence:=v_settings.next_sequence;
 update public.schoolpro_application_number_settings
  set next_sequence=next_sequence+1,updated_at=now() where school_id=p_school_id;
 select upper(regexp_replace(coalesce(name,'SCHOOL'),'[^A-Za-z0-9]+','','g'))
  into v_prefix from public.schoolpro_schools where id=p_school_id;
 v_result:=replace(v_settings.number_template,'{PREFIX}',coalesce(v_prefix,'SCHOOL'));
 v_result:=replace(v_result,'{YYYY}',to_char(current_date,'YYYY'));
 v_result:=replace(v_result,'{YY}',to_char(current_date,'YY'));
 v_result:=replace(v_result,'{SEQ}',case when length(v_sequence::text)>v_settings.sequence_width
  then v_sequence::text else lpad(v_sequence::text,v_settings.sequence_width,'0') end);
 return v_result;
end;
$function$;
revoke all on function public.schoolpro_generate_application_number(uuid) from public,anon,authenticated;

create or replace function public.schoolpro_save_application_number_template(p_school_id uuid,p_template text,p_sequence_width integer)
returns void language plpgsql security definer set search_path=''
as $function$
declare v_existing_max bigint:=0;
begin
 if auth.uid() is null or not private.has_school_access(p_school_id,array['proprietor'::public.school_member_role,'administrator'::public.school_member_role]) then
  raise exception 'Proprietor or Administrator access is required to configure application numbers';
 end if;
 if p_template is null or length(btrim(p_template))=0 or length(p_template)>100
  or (length(p_template)-length(replace(p_template,'{SEQ}','')))/5<>1
  or position('{' in replace(replace(replace(replace(p_template,'{PREFIX}',''),'{YYYY}',''),'{YY}',''),'{SEQ}',''))>0
  or position('}' in replace(replace(replace(replace(p_template,'{PREFIX}',''),'{YYYY}',''),'{YY}',''),'{SEQ}',''))>0
  or p_sequence_width not between 1 and 12 then
  raise exception 'Use a valid template with exactly one {SEQ}, optional {PREFIX}, {YYYY} or {YY}, and 1 to 12 serial digits';
 end if;
 select coalesce(max(serial),0) into v_existing_max from (
  select ((regexp_match(application_number,'([0-9]+)$'))[1])::bigint serial
   from public.schoolpro_admissions where school_id=p_school_id and application_number ~ '[0-9]+$'
    and application_number !~ '^APP-[A-F0-9]{10}$'
    and length((regexp_match(application_number,'([0-9]+)$'))[1])<18
  union all
  select ((regexp_match(application_number,'([0-9]+)$'))[1])::bigint serial
   from public.schoolpro_students where school_id=p_school_id and application_number ~ '[0-9]+$'
    and length((regexp_match(application_number,'([0-9]+)$'))[1])<18
 ) existing_serials;
 insert into public.schoolpro_application_number_settings
  (school_id,number_template,sequence_width,next_sequence,updated_by,updated_at)
 values(p_school_id,btrim(p_template),p_sequence_width,greatest(v_existing_max+1,1),auth.uid(),now())
 on conflict(school_id) do update set
  number_template=excluded.number_template,sequence_width=excluded.sequence_width,
  next_sequence=greatest(public.schoolpro_application_number_settings.next_sequence,excluded.next_sequence),
  updated_by=auth.uid(),updated_at=now();
end;
$function$;
revoke all on function public.schoolpro_save_application_number_template(uuid,text,integer) from public,anon;
grant execute on function public.schoolpro_save_application_number_template(uuid,text,integer) to authenticated;

create or replace function private.schoolpro_assign_application_number()
returns trigger language plpgsql security definer set search_path=''
as $function$
declare v_existing_max bigint:=0; v_new_serial bigint;
begin
 if nullif(btrim(new.application_number),'') is null
  or new.application_number ~ '^APP-[0-9]{8,10}$'
  or new.application_number ~ '^APP-[A-F0-9]{10}$' then
  new.application_number:=public.schoolpro_generate_application_number(new.school_id);
 elsif new.application_number ~ '[0-9]+$'
  and length((regexp_match(new.application_number,'([0-9]+)$'))[1])<18 then
  v_new_serial:=((regexp_match(new.application_number,'([0-9]+)$'))[1])::bigint;
  select coalesce(max(serial),0) into v_existing_max from (
   select ((regexp_match(application_number,'([0-9]+)$'))[1])::bigint serial
    from public.schoolpro_admissions where school_id=new.school_id and application_number ~ '[0-9]+$'
     and application_number !~ '^APP-[A-F0-9]{10}$'
     and length((regexp_match(application_number,'([0-9]+)$'))[1])<18
   union all
   select ((regexp_match(application_number,'([0-9]+)$'))[1])::bigint serial
    from public.schoolpro_students where school_id=new.school_id and application_number ~ '[0-9]+$'
     and length((regexp_match(application_number,'([0-9]+)$'))[1])<18
  ) existing_serials;
  insert into public.schoolpro_application_number_settings
   (school_id,number_template,sequence_width,next_sequence,updated_by,updated_at)
  values(new.school_id,'{PREFIX}/{YYYY}/{SEQ}',4,greatest(v_existing_max+1,v_new_serial+1,1),auth.uid(),now())
  on conflict(school_id) do update set
   next_sequence=greatest(public.schoolpro_application_number_settings.next_sequence,v_existing_max+1,v_new_serial+1),
   updated_at=now();
 end if;
 return new;
end;
$function$;
revoke all on function private.schoolpro_assign_application_number() from public,anon,authenticated;
drop trigger if exists schoolpro_assign_application_number on public.schoolpro_admissions;
create trigger schoolpro_assign_application_number before insert on public.schoolpro_admissions
 for each row execute function private.schoolpro_assign_application_number();

-- Keep the application reference on the student after an accepted offer is converted to enrolment.
create or replace function private.schoolpro_copy_application_number_to_student()
returns trigger language plpgsql security definer set search_path=''
as $function$
begin
 if new.admitted_student_id is not null and nullif(btrim(new.application_number),'') is not null then
  update public.schoolpro_students set application_number=coalesce(nullif(btrim(application_number),''),new.application_number)
  where id=new.admitted_student_id and school_id=new.school_id;
 end if;
 return new;
end;
$function$;
revoke all on function private.schoolpro_copy_application_number_to_student() from public,anon,authenticated;
drop trigger if exists schoolpro_copy_application_number_to_student on public.schoolpro_admissions;
create trigger schoolpro_copy_application_number_to_student
 after insert or update of admitted_student_id,application_number on public.schoolpro_admissions
 for each row execute function private.schoolpro_copy_application_number_to_student();

-- Existing-student imports and manual student records also advance the application serial.
create or replace function private.schoolpro_sync_application_sequence_from_student()
returns trigger language plpgsql security definer set search_path=''
as $function$
declare v_serial bigint; v_existing_max bigint:=0;
begin
 if new.application_number ~ '[0-9]+$'
  and length((regexp_match(new.application_number,'([0-9]+)$'))[1])<18 then
  v_serial:=((regexp_match(new.application_number,'([0-9]+)$'))[1])::bigint;
  select coalesce(max(serial),0) into v_existing_max from (
   select ((regexp_match(application_number,'([0-9]+)$'))[1])::bigint serial
    from public.schoolpro_admissions where school_id=new.school_id and application_number ~ '[0-9]+$'
     and application_number !~ '^APP-[A-F0-9]{10}$'
     and length((regexp_match(application_number,'([0-9]+)$'))[1])<18
   union all
   select ((regexp_match(application_number,'([0-9]+)$'))[1])::bigint serial
    from public.schoolpro_students where school_id=new.school_id and application_number ~ '[0-9]+$'
     and length((regexp_match(application_number,'([0-9]+)$'))[1])<18
  ) existing_serials;
  insert into public.schoolpro_application_number_settings(school_id,number_template,sequence_width,next_sequence,updated_by,updated_at)
  values(new.school_id,'{PREFIX}/{YYYY}/{SEQ}',4,greatest(v_existing_max+1,v_serial+1,1),auth.uid(),now())
  on conflict(school_id) do update set
   next_sequence=greatest(public.schoolpro_application_number_settings.next_sequence,v_existing_max+1,v_serial+1),
   updated_at=now();
 end if;
 return new;
end;
$function$;
revoke all on function private.schoolpro_sync_application_sequence_from_student() from public,anon,authenticated;
drop trigger if exists schoolpro_sync_application_sequence_from_student on public.schoolpro_students;
create trigger schoolpro_sync_application_sequence_from_student
 after insert or update of school_id,application_number on public.schoolpro_students
 for each row execute function private.schoolpro_sync_application_sequence_from_student();

-- Admission numbers and application numbers are distinct identifiers.
-- Let the existing admission-number trigger allocate the student admission number.
create or replace function public.admit_schoolpro_applicant(p_application uuid)
returns uuid language plpgsql security definer set search_path=''
as $function$
declare a public.schoolpro_admissions; sid uuid; v_class uuid; v_count integer;
begin
 select * into a from public.schoolpro_admissions where id=p_application for update;
 if a.id is null then raise exception 'Application not found'; end if;
 if not private.schoolpro_module_allowed(a.school_id,'admissions') then raise exception 'Module permission denied: admissions'; end if;
 if a.admitted_student_id is not null then
  if not exists(select 1 from public.schoolpro_students s where s.id=a.admitted_student_id and s.school_id=a.school_id) then
   raise exception 'Existing admitted student is not valid for this school';
  end if;
  return a.admitted_student_id;
 end if;
 v_class:=null;
 if a.class_id is not null then
  select c.id into v_class from public.schoolpro_classes c where c.id=a.class_id and c.school_id=a.school_id and c.archived_at is null;
  if not found then raise exception 'Application class assignment is invalid for this school'; end if;
 elsif nullif(btrim(a.class_applied),'') is not null then
  select count(*),min(c.id) into v_count,v_class from public.schoolpro_classes c
  where c.school_id=a.school_id and c.archived_at is null and (
   lower(btrim(c.name))=lower(btrim(a.class_applied))
   or lower(btrim(c.name||case when nullif(btrim(c.arm),'') is null then '' else ' '||btrim(c.arm) end))=lower(btrim(a.class_applied))
  );
  if v_count<>1 then v_class:=null; end if;
 end if;
 insert into public.schoolpro_students(
  school_id,admission_number,first_name,last_name,class_name,class_id,gender,date_of_birth,
  guardian_name,guardian_phone,guardian_email,status
 ) values(
  a.school_id,null,
  coalesce(nullif(btrim(a.first_name),''),nullif(split_part(btrim(a.applicant_name),' ',1),''),'Student'),
  coalesce(nullif(btrim(a.last_name),''),'Student'),
  coalesce(nullif(btrim(a.class_applied),''),'Unassigned'),v_class,a.gender,a.date_of_birth,
  a.guardian_name,a.guardian_contact,nullif(lower(btrim(coalesce(a.guardian_email,''))),''),'active'
 ) returning id into sid;
 update public.schoolpro_admissions set status='admitted',reviewed_by=auth.uid(),reviewed_at=now(),admitted_student_id=sid where id=a.id;
 return sid;
end;
$function$;
