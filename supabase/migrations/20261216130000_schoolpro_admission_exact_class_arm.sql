-- Preserve exact class/arm identity throughout admission and enrolment.
alter table public.schoolpro_admissions
  add column if not exists class_id uuid
  references public.schoolpro_classes(id) on delete set null;

create or replace function public.schoolpro_validate_admission_class()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.class_id is not null and not exists (
    select 1 from public.schoolpro_classes c
    where c.id = new.class_id
      and c.school_id = new.school_id
      and c.archived_at is null
  ) then
    raise exception 'Selected class or arm is not active for this school';
  end if;
  return new;
end;
$$;

drop trigger if exists schoolpro_admission_class_guard on public.schoolpro_admissions;
create trigger schoolpro_admission_class_guard
before insert or update of class_id, school_id on public.schoolpro_admissions
for each row execute function public.schoolpro_validate_admission_class();

create or replace function public.list_schoolpro_public_admission_classes(p_school uuid)
returns table(class_id uuid, class_name text, arm text, display_name text)
language sql
stable
security definer
set search_path = ''
as $$
  select c.id, c.name, c.arm,
         c.name || case when nullif(btrim(c.arm),'') is null then '' else ' ' || btrim(c.arm) end
  from public.schoolpro_classes c
  join public.schoolpro_site_settings s on s.school_id = c.school_id
  where c.school_id = p_school
    and c.archived_at is null
    and s.is_published = true
    and s.admissions_open = true
  order by c.name, c.arm;
$$;
revoke all on function public.list_schoolpro_public_admission_classes(uuid) from public;
grant execute on function public.list_schoolpro_public_admission_classes(uuid) to anon, authenticated;

create or replace function public.submit_schoolpro_application_with_profiles_and_class(
  p_school uuid, p_first text, p_last text, p_gender text, p_dob date,
  p_guardian text, p_phone text, p_email text, p_class text, p_previous text,
  p_profile jsonb, p_support_profile jsonb, p_class_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_result jsonb;
  v_application_id uuid;
begin
  if p_class_id is null or not exists (
    select 1 from public.schoolpro_classes c
    where c.id = p_class_id and c.school_id = p_school and c.archived_at is null
  ) then
    raise exception 'Select an active class and arm offered by this school';
  end if;

  v_result := public.submit_schoolpro_application_with_profiles(
    p_school, p_first, p_last, p_gender, p_dob, p_guardian, p_phone,
    p_email, p_class, p_previous, p_profile, p_support_profile
  );
  v_application_id := (v_result->>'application_id')::uuid;

  update public.schoolpro_admissions a
  set class_id = p_class_id,
      class_applied = c.name || case when nullif(btrim(c.arm),'') is null then '' else ' ' || btrim(c.arm) end
  from public.schoolpro_classes c
  where a.id = v_application_id and a.school_id = p_school
    and c.id = p_class_id and c.school_id = p_school and c.archived_at is null;
  if not found then
    raise exception 'The application class assignment could not be saved';
  end if;
  return v_result;
end;
$$;
revoke all on function public.submit_schoolpro_application_with_profiles_and_class(uuid,text,text,text,date,text,text,text,text,text,jsonb,jsonb,uuid) from public;
grant execute on function public.submit_schoolpro_application_with_profiles_and_class(uuid,text,text,text,date,text,text,text,text,text,jsonb,jsonb,uuid) to service_role;

create or replace function public.admit_schoolpro_applicant(p_application uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  a public.schoolpro_admissions;
  sid uuid;
  adm text;
  v_class uuid;
  v_count integer;
begin
  select * into a from public.schoolpro_admissions where id = p_application for update;
  if a.id is null then raise exception 'Application not found'; end if;
  if not private.schoolpro_module_allowed(a.school_id, 'admissions') then
    raise exception 'Module permission denied: admissions';
  end if;
  if a.admitted_student_id is not null then
    if not exists (
      select 1 from public.schoolpro_students s
      where s.id = a.admitted_student_id and s.school_id = a.school_id
    ) then raise exception 'Existing admitted student is not valid for this school'; end if;
    return a.admitted_student_id;
  end if;

  v_class := null;
  if a.class_id is not null then
    select c.id into v_class from public.schoolpro_classes c
    where c.id = a.class_id and c.school_id = a.school_id and c.archived_at is null;
    if not found then raise exception 'Application class assignment is invalid for this school'; end if;
  elsif nullif(btrim(a.class_applied), '') is not null then
    select count(*), min(c.id) into v_count, v_class
    from public.schoolpro_classes c
    where c.school_id = a.school_id and c.archived_at is null and (
      lower(btrim(c.name)) = lower(btrim(a.class_applied))
      or lower(btrim(c.name || case when nullif(btrim(c.arm),'') is null then '' else ' ' || btrim(c.arm) end)) = lower(btrim(a.class_applied))
    );
    if v_count <> 1 then v_class := null; end if;
  end if;

  adm := coalesce(nullif(btrim(a.application_number), ''), 'ADM-' || upper(substr(replace(a.id::text, '-', ''), 1, 8)));
  insert into public.schoolpro_students(
    school_id, admission_number, first_name, last_name, class_name, class_id, gender,
    date_of_birth, guardian_name, guardian_phone, guardian_email, status
  ) values (
    a.school_id, adm,
    coalesce(nullif(btrim(a.first_name), ''), nullif(split_part(btrim(a.applicant_name), ' ', 1), ''), 'Student'),
    coalesce(nullif(btrim(a.last_name), ''), 'Student'),
    coalesce(nullif(btrim(a.class_applied), ''), 'Unassigned'), v_class, a.gender,
    a.date_of_birth, a.guardian_name, a.guardian_contact,
    nullif(lower(btrim(coalesce(a.guardian_email, ''))), ''),
    'active'
  ) returning id into sid;

  update public.schoolpro_admissions
  set status = 'admitted', reviewed_by = auth.uid(), reviewed_at = now(), admitted_student_id = sid
  where id = a.id;
  return sid;
end;
$$;
