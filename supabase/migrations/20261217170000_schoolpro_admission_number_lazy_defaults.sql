-- Bootstrap a school's default admission-number sequence on first automatic enrolment.
-- Manual/imported numbers also initialize the settings row, so first-use schools remain consistent.
create or replace function public.schoolpro_generate_admission_number(p_school_id uuid)
returns text
language plpgsql security definer set search_path = ''
as $function$
declare
  v_settings public.schoolpro_admission_number_settings;
  v_sequence bigint;
  v_prefix text;
  v_result text;
  v_existing_max bigint := 0;
begin
  if auth.uid() is null or not private.has_school_access(p_school_id, array['proprietor'::public.school_member_role, 'administrator'::public.school_member_role]) then
    raise exception 'Proprietor or Administrator access is required to generate admission numbers';
  end if;

  -- Only scan historical student numbers when this school has no settings row yet.
  select * into v_settings
  from public.schoolpro_admission_number_settings
  where school_id = p_school_id;

  if not found then
    select coalesce(max(((regexp_match(admission_number, '([0-9]+)$'))[1])::bigint), 0)
      into v_existing_max
    from public.schoolpro_students
    where school_id = p_school_id
      and admission_number ~ '[0-9]+$'
      and length((regexp_match(admission_number, '([0-9]+)$'))[1]) < 18;

    -- Concurrent first-use requests race safely on the school primary key.
    insert into public.schoolpro_admission_number_settings
      (school_id, number_template, sequence_width, next_sequence, updated_by, updated_at)
    values
      (p_school_id, '{PREFIX}/{YYYY}/{SEQ}', 4, greatest(v_existing_max + 1, 1), auth.uid(), now())
    on conflict (school_id) do nothing;
  end if;

  -- Serialize generation so two simultaneous enrolments cannot receive the same serial.
  select * into v_settings
  from public.schoolpro_admission_number_settings
  where school_id = p_school_id
  for update;

  if not found then
    raise exception 'Admission-number settings could not be initialized for this school';
  end if;

  v_sequence := v_settings.next_sequence;
  update public.schoolpro_admission_number_settings
  set next_sequence = next_sequence + 1, updated_at = now()
  where school_id = p_school_id;

  select upper(regexp_replace(coalesce(name, 'SCHOOL'), '[^A-Za-z0-9]+', '', 'g'))
    into v_prefix
  from public.schoolpro_schools
  where id = p_school_id;

  v_result := replace(v_settings.number_template, '{PREFIX}', coalesce(v_prefix, 'SCHOOL'));
  v_result := replace(v_result, '{YYYY}', to_char(current_date, 'YYYY'));
  v_result := replace(v_result, '{YY}', to_char(current_date, 'YY'));
  v_result := replace(
    v_result,
    '{SEQ}',
    case
      when length(v_sequence::text) > v_settings.sequence_width then v_sequence::text
      else lpad(v_sequence::text, v_settings.sequence_width, '0')
    end
  );

  return v_result;
end;
$function$;

-- Keep manually entered and imported admission numbers ahead of the generated sequence.
create or replace function private.schoolpro_assign_admission_number()
returns trigger language plpgsql security definer set search_path = ''
as $function$
declare
  v_existing_max bigint := 0;
  v_new_sequence bigint;
  v_settings_exists boolean;
begin
  if nullif(btrim(new.admission_number), '') is null then
    new.admission_number := public.schoolpro_generate_admission_number(new.school_id);
  elsif new.admission_number ~ '[0-9]+$'
    and length((regexp_match(new.admission_number, '([0-9]+)$'))[1]) < 18 then
    v_new_sequence := ((regexp_match(new.admission_number, '([0-9]+)$'))[1])::bigint;

    select exists (
      select 1 from public.schoolpro_admission_number_settings
      where school_id = new.school_id
    ) into v_settings_exists;

    if not v_settings_exists then
      select coalesce(max(((regexp_match(admission_number, '([0-9]+)$'))[1])::bigint), 0)
        into v_existing_max
      from public.schoolpro_students
      where school_id = new.school_id
        and admission_number ~ '[0-9]+$'
        and length((regexp_match(admission_number, '([0-9]+)$'))[1]) < 18;

      insert into public.schoolpro_admission_number_settings
        (school_id, number_template, sequence_width, next_sequence, updated_by, updated_at)
      values
        (new.school_id, '{PREFIX}/{YYYY}/{SEQ}', 4, greatest(v_existing_max + 1, v_new_sequence + 1, 1), auth.uid(), now())
      on conflict (school_id) do update
        set next_sequence = greatest(public.schoolpro_admission_number_settings.next_sequence, excluded.next_sequence),
            updated_at = now();
    else
      update public.schoolpro_admission_number_settings
      set next_sequence = greatest(next_sequence, v_new_sequence + 1), updated_at = now()
      where school_id = new.school_id;
    end if;
  end if;

  return new;
end;
$function$;
revoke all on function private.schoolpro_assign_admission_number() from public, anon, authenticated;
