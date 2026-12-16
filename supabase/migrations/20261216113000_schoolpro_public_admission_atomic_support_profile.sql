begin;

-- Submit the public application and its optional support profile in one
-- transaction. The existing profile RPC remains the authoritative admission,
-- validation, rate-limit and application-number gate.
create or replace function public.submit_schoolpro_application_with_profiles(
  p_school uuid,
  p_first text,
  p_last text,
  p_gender text,
  p_dob date,
  p_guardian text,
  p_phone text,
  p_email text,
  p_class text,
  p_previous text,
  p_profile jsonb,
  p_support_profile jsonb
)
returns jsonb
language plpgsql
security definer
set search_path to ''
as $function$
declare
  v_result jsonb;
  v_application_id uuid;
  v_support jsonb := coalesce(p_support_profile, '{}'::jsonb);
  v_allowed_keys text[] := array[
    'disability_status','disability_details','disabilities_or_support_needs',
    'learning_support_needs','accessibility_requirements','communication_support_needs',
    'mobility_support_needs','medical_conditions','current_medications',
    'dietary_requirements','preferred_language','languages_spoken',
    'other_support_notes','blood_group','recurrent_illnesses',
    'immunization_status','emergency_notes'
  ];
begin
  if jsonb_typeof(v_support) <> 'object' then
    raise exception 'Disability and support information must be an object';
  end if;

  if exists (
    select 1 from jsonb_each(v_support) item
    where item.key <> all(v_allowed_keys)
       or jsonb_typeof(item.value) not in ('string','null')
       or (jsonb_typeof(item.value) = 'string' and length(item.value #>> '{}') > 2000)
  ) then
    raise exception 'Disability and support information contains unsupported fields or exceeds the allowed length';
  end if;

  if nullif(btrim(v_support->>'disability_status'), '') is not null
     and v_support->>'disability_status' not in
       ('none_disclosed','disclosed','assessment_pending','prefer_not_to_say') then
    raise exception 'Disability status contains an invalid value';
  end if;

  -- This call creates the application and persists the validated general
  -- profile. Any later failure in this wrapper rolls that insert back too.
  v_result := public.submit_schoolpro_application_with_profile(
    p_school, p_first, p_last, p_gender, p_dob, p_guardian, p_phone,
    p_email, p_class, p_previous, p_profile
  );
  v_application_id := (v_result->>'application_id')::uuid;

  if exists (select 1 from jsonb_each(v_support) item where item.value <> 'null'::jsonb and nullif(btrim(item.value #>> '{}'), '') is not null) then
    update public.schoolpro_admissions
    set disability_status = nullif(btrim(v_support->>'disability_status'), ''),
        disability_details = nullif(btrim(v_support->>'disability_details'), ''),
        disabilities_or_support_needs = nullif(btrim(v_support->>'disabilities_or_support_needs'), ''),
        learning_support_needs = nullif(btrim(v_support->>'learning_support_needs'), ''),
        accessibility_requirements = nullif(btrim(v_support->>'accessibility_requirements'), ''),
        communication_support_needs = nullif(btrim(v_support->>'communication_support_needs'), ''),
        mobility_support_needs = nullif(btrim(v_support->>'mobility_support_needs'), ''),
        medical_conditions = nullif(btrim(v_support->>'medical_conditions'), ''),
        current_medications = nullif(btrim(v_support->>'current_medications'), ''),
        dietary_requirements = nullif(btrim(v_support->>'dietary_requirements'), ''),
        preferred_language = nullif(btrim(v_support->>'preferred_language'), ''),
        languages_spoken = nullif(btrim(v_support->>'languages_spoken'), ''),
        other_support_notes = nullif(btrim(v_support->>'other_support_notes'), ''),
        blood_group = nullif(btrim(v_support->>'blood_group'), ''),
        recurrent_illnesses = nullif(btrim(v_support->>'recurrent_illnesses'), ''),
        immunization_status = nullif(btrim(v_support->>'immunization_status'), ''),
        emergency_notes = nullif(btrim(v_support->>'emergency_notes'), '')
    where id = v_application_id and school_id = p_school;

    if not found then
      raise exception 'The application support profile could not be saved';
    end if;
  end if;

  return v_result;
end
$function$;

revoke all on function public.submit_schoolpro_application_with_profiles(
  uuid,text,text,text,date,text,text,text,text,text,jsonb,jsonb
) from public, anon, authenticated;
grant execute on function public.submit_schoolpro_application_with_profiles(
  uuid,text,text,text,date,text,text,text,text,text,jsonb,jsonb
) to service_role;

commit;
