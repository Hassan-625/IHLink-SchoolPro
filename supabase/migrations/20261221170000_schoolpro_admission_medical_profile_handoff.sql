-- Preserve optional health and learning-support details captured during
-- admission when an accepted applicant becomes an enrolled student.
alter table public.schoolpro_admissions
  add column if not exists allergies text;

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

  if num_nonnulls(
    nullif(btrim(coalesce(a.allergies, '')), ''),
    nullif(btrim(coalesce(a.disability_status, '')), ''),
    nullif(btrim(coalesce(a.disability_details, '')), ''),
    nullif(btrim(coalesce(a.disabilities_or_support_needs, '')), ''),
    nullif(btrim(coalesce(a.learning_support_needs, '')), ''),
    nullif(btrim(coalesce(a.accessibility_requirements, '')), ''),
    nullif(btrim(coalesce(a.communication_support_needs, '')), ''),
    nullif(btrim(coalesce(a.mobility_support_needs, '')), ''),
    nullif(btrim(coalesce(a.medical_conditions, '')), ''),
    nullif(btrim(coalesce(a.current_medications, '')), ''),
    nullif(btrim(coalesce(a.dietary_requirements, '')), ''),
    nullif(btrim(coalesce(a.preferred_language, '')), ''),
    nullif(btrim(coalesce(a.languages_spoken, '')), ''),
    nullif(btrim(coalesce(a.other_support_notes, '')), ''),
    nullif(btrim(coalesce(a.blood_group, '')), ''),
    nullif(btrim(coalesce(a.recurrent_illnesses, '')), ''),
    nullif(btrim(coalesce(a.immunization_status, '')), ''),
    nullif(btrim(coalesce(a.emergency_notes, '')), '')
  ) > 0 then
    insert into public.schoolpro_student_medical_profiles (
      school_id, student_id, allergies, disability_status, disability_details,
      disabilities_or_support_needs, learning_support_needs, accessibility_requirements,
      communication_support_needs, mobility_support_needs, medical_conditions,
      current_medications, dietary_requirements, preferred_language, languages_spoken,
      other_support_notes, blood_group, recurrent_illnesses, immunization_status,
      emergency_notes, updated_by
    ) values (
      a.school_id, sid, nullif(btrim(coalesce(a.allergies, '')), ''),
      nullif(btrim(coalesce(a.disability_status, '')), ''),
      nullif(btrim(coalesce(a.disability_details, '')), ''),
      nullif(btrim(coalesce(a.disabilities_or_support_needs, '')), ''),
      nullif(btrim(coalesce(a.learning_support_needs, '')), ''),
      nullif(btrim(coalesce(a.accessibility_requirements, '')), ''),
      nullif(btrim(coalesce(a.communication_support_needs, '')), ''),
      nullif(btrim(coalesce(a.mobility_support_needs, '')), ''),
      nullif(btrim(coalesce(a.medical_conditions, '')), ''),
      nullif(btrim(coalesce(a.current_medications, '')), ''),
      nullif(btrim(coalesce(a.dietary_requirements, '')), ''),
      nullif(btrim(coalesce(a.preferred_language, '')), ''),
      nullif(btrim(coalesce(a.languages_spoken, '')), ''),
      nullif(btrim(coalesce(a.other_support_notes, '')), ''),
      nullif(btrim(coalesce(a.blood_group, '')), ''),
      nullif(btrim(coalesce(a.recurrent_illnesses, '')), ''),
      nullif(btrim(coalesce(a.immunization_status, '')), ''),
      nullif(btrim(coalesce(a.emergency_notes, '')), ''),
      auth.uid()
    )
    on conflict (school_id, student_id) do update set
      allergies = coalesce(excluded.allergies, schoolpro_student_medical_profiles.allergies),
      disability_status = coalesce(excluded.disability_status, schoolpro_student_medical_profiles.disability_status),
      disability_details = coalesce(excluded.disability_details, schoolpro_student_medical_profiles.disability_details),
      disabilities_or_support_needs = coalesce(excluded.disabilities_or_support_needs, schoolpro_student_medical_profiles.disabilities_or_support_needs),
      learning_support_needs = coalesce(excluded.learning_support_needs, schoolpro_student_medical_profiles.learning_support_needs),
      accessibility_requirements = coalesce(excluded.accessibility_requirements, schoolpro_student_medical_profiles.accessibility_requirements),
      communication_support_needs = coalesce(excluded.communication_support_needs, schoolpro_student_medical_profiles.communication_support_needs),
      mobility_support_needs = coalesce(excluded.mobility_support_needs, schoolpro_student_medical_profiles.mobility_support_needs),
      medical_conditions = coalesce(excluded.medical_conditions, schoolpro_student_medical_profiles.medical_conditions),
      current_medications = coalesce(excluded.current_medications, schoolpro_student_medical_profiles.current_medications),
      dietary_requirements = coalesce(excluded.dietary_requirements, schoolpro_student_medical_profiles.dietary_requirements),
      preferred_language = coalesce(excluded.preferred_language, schoolpro_student_medical_profiles.preferred_language),
      languages_spoken = coalesce(excluded.languages_spoken, schoolpro_student_medical_profiles.languages_spoken),
      other_support_notes = coalesce(excluded.other_support_notes, schoolpro_student_medical_profiles.other_support_notes),
      blood_group = coalesce(excluded.blood_group, schoolpro_student_medical_profiles.blood_group),
      recurrent_illnesses = coalesce(excluded.recurrent_illnesses, schoolpro_student_medical_profiles.recurrent_illnesses),
      immunization_status = coalesce(excluded.immunization_status, schoolpro_student_medical_profiles.immunization_status),
      emergency_notes = coalesce(excluded.emergency_notes, schoolpro_student_medical_profiles.emergency_notes),
      updated_by = auth.uid(),
      updated_at = now();
  end if;

  update public.schoolpro_admissions
  set enrollment_status = 'enrolled',
      enrolled_at = coalesce(enrolled_at, now())
  where id = a.id;

  return sid;
end
$function$;
