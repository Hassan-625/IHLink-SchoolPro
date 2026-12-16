begin;

alter table public.schoolpro_admissions
  add column if not exists disability_status text,
  add column if not exists disability_details text,
  add column if not exists disabilities_or_support_needs text,
  add column if not exists learning_support_needs text,
  add column if not exists accessibility_requirements text,
  add column if not exists communication_support_needs text,
  add column if not exists mobility_support_needs text,
  add column if not exists medical_conditions text,
  add column if not exists current_medications text,
  add column if not exists dietary_requirements text,
  add column if not exists preferred_language text,
  add column if not exists languages_spoken text,
  add column if not exists other_support_notes text,
  add column if not exists blood_group text,
  add column if not exists recurrent_illnesses text,
  add column if not exists immunization_status text,
  add column if not exists emergency_notes text;

alter table public.schoolpro_student_medical_profiles
  add column if not exists disabilities_or_support_needs text,
  add column if not exists blood_group text,
  add column if not exists recurrent_illnesses text,
  add column if not exists emergency_notes text,
  add column if not exists disability_status text,
  add column if not exists disability_details text,
  add column if not exists learning_support_needs text,
  add column if not exists accessibility_requirements text,
  add column if not exists communication_support_needs text,
  add column if not exists mobility_support_needs text,
  add column if not exists medical_conditions text,
  add column if not exists current_medications text,
  add column if not exists dietary_requirements text,
  add column if not exists preferred_language text,
  add column if not exists languages_spoken text,
  add column if not exists other_support_notes text,
  add column if not exists immunization_status text;

comment on table public.schoolpro_student_medical_profiles is
  'Restricted student health, disability, accessibility and learning-support profile. Access follows the existing clinic-staff RLS policy.';
comment on column public.schoolpro_student_medical_profiles.disability_status is
  'Student-disclosed disability status; optional and not a basis for admission decisions.';
comment on column public.schoolpro_student_medical_profiles.learning_support_needs is
  'Learning accommodations or support that authorised staff should arrange.';

create or replace function private.sync_schoolpro_admission_support_profile()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
begin
  if new.enrollment_status = 'enrolled'
     and old.enrollment_status is distinct from 'enrolled'
     and new.admitted_student_id is not null then
    insert into public.schoolpro_student_medical_profiles (
      school_id, student_id, disabilities_or_support_needs, disability_status,
      disability_details, learning_support_needs, accessibility_requirements,
      communication_support_needs, mobility_support_needs, medical_conditions,
      current_medications, dietary_requirements, preferred_language,
      languages_spoken, other_support_notes, blood_group, recurrent_illnesses,
      immunization_status, emergency_notes, updated_by
    ) values (
      new.school_id, new.admitted_student_id,
      coalesce(new.disabilities_or_support_needs, new.disability_details),
      new.disability_status, new.disability_details, new.learning_support_needs,
      new.accessibility_requirements, new.communication_support_needs,
      new.mobility_support_needs, new.medical_conditions, new.current_medications,
      new.dietary_requirements, new.preferred_language, new.languages_spoken,
      new.other_support_notes, new.blood_group,
      new.recurrent_illnesses, new.immunization_status, new.emergency_notes, auth.uid()
    )
    on conflict (school_id, student_id) do update set
      disabilities_or_support_needs = excluded.disabilities_or_support_needs,
      disability_status = excluded.disability_status,
      disability_details = excluded.disability_details,
      learning_support_needs = excluded.learning_support_needs,
      accessibility_requirements = excluded.accessibility_requirements,
      communication_support_needs = excluded.communication_support_needs,
      mobility_support_needs = excluded.mobility_support_needs,
      medical_conditions = excluded.medical_conditions,
      current_medications = excluded.current_medications,
      dietary_requirements = excluded.dietary_requirements,
      preferred_language = excluded.preferred_language,
      languages_spoken = excluded.languages_spoken,
      other_support_notes = excluded.other_support_notes,
      blood_group = excluded.blood_group,
      recurrent_illnesses = excluded.recurrent_illnesses,
      immunization_status = excluded.immunization_status,
      emergency_notes = excluded.emergency_notes,
      updated_by = auth.uid(),
      updated_at = now();
  end if;
  return new;
end
$function$;

revoke all on function private.sync_schoolpro_admission_support_profile() from public, anon, authenticated;

drop trigger if exists schoolpro_sync_admission_support_profile on public.schoolpro_admissions;
create trigger schoolpro_sync_admission_support_profile
after update of enrollment_status on public.schoolpro_admissions
for each row execute function private.sync_schoolpro_admission_support_profile();

commit;
