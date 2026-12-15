begin;

-- Keep the registrar's completed enrolment profile on the application until
-- the accepted applicant is converted into a SchoolPro student.
alter table public.schoolpro_admissions
  add column if not exists admission_date date,
  add column if not exists residential_address text,
  add column if not exists city text,
  add column if not exists state_of_origin text,
  add column if not exists local_government_area text,
  add column if not exists nationality text,
  add column if not exists emergency_contact_name text,
  add column if not exists emergency_contact_relationship text,
  add column if not exists emergency_contact_phone text,
  add column if not exists second_guardian_name text,
  add column if not exists second_guardian_relationship text,
  add column if not exists second_guardian_phone text,
  add column if not exists second_guardian_email text,
  add column if not exists previous_class text,
  add column if not exists previous_school_address text,
  add column if not exists last_academic_session text;

create or replace function public.finalize_schoolpro_enrollment(p_application uuid)
returns uuid
language plpgsql
security definer
set search_path to ''
as $function$
declare
  a public.schoolpro_admissions;
  sid uuid;
begin
  if auth.uid() is null then
    raise exception 'Authentication required';
  end if;

  select * into a
  from public.schoolpro_admissions
  where id = p_application
  for update;

  if a.id is null then
    raise exception 'Application not found';
  end if;

  if not private.schoolpro_module_allowed(a.school_id, 'admissions') then
    raise exception 'Module permission denied: admissions';
  end if;

  if not (
    public.schoolpro_member_can_manage(a.school_id)
    or exists (
      select 1
      from public.schoolpro_members m
      where m.school_id = a.school_id
        and m.user_id = auth.uid()
        and m.role::text in ('registrar', 'admissions_officer')
    )
  ) then
    raise exception 'Not authorized';
  end if;

  if not exists (
    select 1
    from public.schoolpro_admission_offers o
    join public.schoolpro_admission_acceptances x
      on x.offer_id = o.id
     and x.application_id = o.application_id
    where o.application_id = a.id
      and o.status = 'accepted'
      and o.accepted_at is not null
      and x.terms_accepted = true
  ) then
    raise exception 'The current admission offer has not been accepted with terms';
  end if;

  if nullif(btrim(coalesce(a.residential_address, '')), '') is null
     or nullif(btrim(coalesce(a.city, '')), '') is null
     or nullif(btrim(coalesce(a.state_of_origin, '')), '') is null
     or nullif(btrim(coalesce(a.local_government_area, '')), '') is null
     or nullif(btrim(coalesce(a.nationality, '')), '') is null
     or nullif(btrim(coalesce(a.emergency_contact_name, '')), '') is null
     or nullif(btrim(coalesce(a.emergency_contact_relationship, '')), '') is null
     or nullif(btrim(coalesce(a.emergency_contact_phone, '')), '') is null then
    raise exception 'Student enrolment requires residential address, city, state of origin, local government area, nationality and emergency contact details';
  end if;

  sid := public.admit_schoolpro_applicant(a.id);

  update public.schoolpro_students s
  set admission_date = coalesce(a.admission_date, s.admission_date, current_date),
      residential_address = a.residential_address,
      city = a.city,
      state_of_origin = a.state_of_origin,
      local_government_area = a.local_government_area,
      nationality = a.nationality,
      emergency_contact_name = a.emergency_contact_name,
      emergency_contact_relationship = a.emergency_contact_relationship,
      emergency_contact_phone = a.emergency_contact_phone,
      second_guardian_name = a.second_guardian_name,
      second_guardian_relationship = a.second_guardian_relationship,
      second_guardian_phone = a.second_guardian_phone,
      second_guardian_email = a.second_guardian_email,
      previous_class = a.previous_class,
      previous_school_address = a.previous_school_address,
      last_academic_session = a.last_academic_session
  where s.id = sid
    and s.school_id = a.school_id;

  if not found then
    raise exception 'The admitted student record could not be updated with enrolment details';
  end if;

  update public.schoolpro_admissions
  set enrollment_status = 'enrolled',
      enrolled_at = coalesce(enrolled_at, now())
  where id = a.id;

  return sid;
end
$function$;

commit;
