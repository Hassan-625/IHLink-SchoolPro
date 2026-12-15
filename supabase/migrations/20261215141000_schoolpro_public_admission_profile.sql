begin;

create or replace function public.submit_schoolpro_application_with_profile(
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
  p_profile jsonb
)
returns jsonb
language plpgsql
security definer
set search_path to ''
as $function$
declare
  v_profile jsonb := coalesce(p_profile, '{}'::jsonb);
  v_email text := nullif(lower(btrim(p_email)), '');
  v_second_email text := nullif(lower(btrim(v_profile->>'second_guardian_email')), '');
  v_result jsonb;
  v_application_id uuid;
  v_hour_count integer;
  v_day_count integer;
  v_allowed_keys text[] := array[
    'residential_address','city','state_of_origin','local_government_area','nationality',
    'emergency_contact_name','emergency_contact_relationship','emergency_contact_phone',
    'second_guardian_name','second_guardian_relationship','second_guardian_phone',
    'second_guardian_email','previous_class','previous_school_address','last_academic_session'
  ];
  v_address text := nullif(btrim(v_profile->>'residential_address'), '');
  v_city text := nullif(btrim(v_profile->>'city'), '');
  v_state text := nullif(btrim(v_profile->>'state_of_origin'), '');
  v_lga text := nullif(btrim(v_profile->>'local_government_area'), '');
  v_nationality text := nullif(btrim(v_profile->>'nationality'), '');
  v_emergency_name text := nullif(btrim(v_profile->>'emergency_contact_name'), '');
  v_emergency_relationship text := nullif(btrim(v_profile->>'emergency_contact_relationship'), '');
  v_emergency_phone text := nullif(btrim(v_profile->>'emergency_contact_phone'), '');
  v_second_name text := nullif(btrim(v_profile->>'second_guardian_name'), '');
  v_second_relationship text := nullif(btrim(v_profile->>'second_guardian_relationship'), '');
  v_second_phone text := nullif(btrim(v_profile->>'second_guardian_phone'), '');
  v_previous_class text := nullif(btrim(v_profile->>'previous_class'), '');
  v_previous_address text := nullif(btrim(v_profile->>'previous_school_address'), '');
  v_last_session text := nullif(btrim(v_profile->>'last_academic_session'), '');
begin
  if jsonb_typeof(v_profile) <> 'object' then
    raise exception 'Student profile must be an object';
  end if;

  if exists (
    select 1 from jsonb_each(v_profile) item
    where item.key <> all(v_allowed_keys)
       or jsonb_typeof(item.value) not in ('string','null')
  ) then
    raise exception 'Student profile contains unsupported fields or values';
  end if;

  if v_address is null or v_city is null or v_state is null or v_lga is null
     or v_nationality is null or v_emergency_name is null
     or v_emergency_relationship is null or v_emergency_phone is null then
    raise exception 'Residential address, city, state of origin, LGA, nationality and emergency contact details are required';
  end if;

  if length(v_address)>300 or length(v_city)>100 or length(v_state)>100
     or length(v_lga)>100 or length(v_nationality)>80
     or length(v_emergency_name)>120 or length(v_emergency_relationship)>80
     or length(v_emergency_phone)>32 or length(coalesce(v_second_name,''))>120
     or length(coalesce(v_second_relationship,''))>80 or length(coalesce(v_second_phone,''))>32
     or length(coalesce(v_previous_class,''))>80 or length(coalesce(v_previous_address,''))>300
     or length(coalesce(v_last_session,''))>80 then
    raise exception 'One or more student profile fields exceed the allowed length';
  end if;

  if regexp_replace(v_emergency_phone, '[^0-9]', '', 'g') !~ '^[0-9]{7,15}$'
     or (v_second_phone is not null and regexp_replace(v_second_phone, '[^0-9]', '', 'g') !~ '^[0-9]{7,15}$') then
    raise exception 'Enter a valid emergency or second guardian phone number';
  end if;

  if v_email is not null and (
    length(v_email)>254 or
    v_email !~ '^[A-Za-z0-9.!#$%&''*+/=?^_{|}~-]+@[A-Za-z0-9]([A-Za-z0-9-]{0,61}[A-Za-z0-9])?(\.[A-Za-z0-9]([A-Za-z0-9-]{0,61}[A-Za-z0-9])?)+$'
  ) then
    raise exception 'Enter a valid guardian email address';
  end if;

  if v_second_email is not null and (
    length(v_second_email)>254 or
    v_second_email !~ '^[A-Za-z0-9.!#$%&''*+/=?^_{|}~-]+@[A-Za-z0-9]([A-Za-z0-9-]{0,61}[A-Za-z0-9])?(\.[A-Za-z0-9]([A-Za-z0-9-]{0,61}[A-Za-z0-9])?)+$'
  ) then
    raise exception 'Enter a valid second guardian email address';
  end if;

  -- Serialize by normalized email as well as the existing phone-based abuse limits.
  if v_email is not null then
    perform pg_catalog.pg_advisory_xact_lock(
      pg_catalog.hashtextextended(p_school::text || '|email|' || v_email, 0)
    );

    select
      count(*) filter (where submitted_at >= now() - interval '1 hour')::integer,
      count(*) filter (where submitted_at >= now() - interval '24 hours')::integer
    into v_hour_count, v_day_count
    from public.schoolpro_admissions
    where school_id = p_school
      and lower(btrim(coalesce(guardian_email, ''))) = v_email
      and submitted_at >= now() - interval '24 hours';

    if coalesce(v_hour_count, 0) >= 3 then
      raise exception 'Too many applications for this contact in a short period; try again later';
    end if;
    if coalesce(v_day_count, 0) >= 5 then
      raise exception 'Application limit reached for this contact; try again later';
    end if;
  end if;

  -- The legacy RPC remains the authoritative school-open, required-field,
  -- phone-rate-limit and application-number gate. Email is written below
  -- after it has been validated here, avoiding its legacy regex implementation.
  v_result := public.submit_schoolpro_application(
    p_school, p_first, p_last, p_gender, p_dob, p_guardian, p_phone,
    null, p_class, p_previous
  );
  v_application_id := (v_result->>'application_id')::uuid;

  update public.schoolpro_admissions
  set guardian_email = v_email,
      residential_address = v_address,
      city = v_city,
      state_of_origin = v_state,
      local_government_area = v_lga,
      nationality = v_nationality,
      emergency_contact_name = v_emergency_name,
      emergency_contact_relationship = v_emergency_relationship,
      emergency_contact_phone = v_emergency_phone,
      second_guardian_name = v_second_name,
      second_guardian_relationship = v_second_relationship,
      second_guardian_phone = v_second_phone,
      second_guardian_email = v_second_email,
      previous_class = v_previous_class,
      previous_school_address = v_previous_address,
      last_academic_session = v_last_session
  where id = v_application_id and school_id = p_school;

  return v_result;
end
$function$;

revoke all on function public.submit_schoolpro_application_with_profile(
  uuid,text,text,text,date,text,text,text,text,text,jsonb
) from public, anon, authenticated;
grant execute on function public.submit_schoolpro_application_with_profile(
  uuid,text,text,text,date,text,text,text,text,text,jsonb
) to service_role;

commit;
