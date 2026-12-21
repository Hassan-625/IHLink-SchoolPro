begin;

-- Ensure every existing school has a sequence row seeded from its current
-- admission numbers. Preserve any configured template, width and higher
-- next_sequence value when a row already exists.
insert into public.schoolpro_admission_number_settings
  (school_id, number_template, sequence_width, next_sequence, updated_at)
select
  schools.id,
  '{PREFIX}/{YYYY}/{SEQ}',
  4,
  greatest(coalesce(numbers.max_suffix, 0) + 1, 1),
  now()
from public.schoolpro_schools schools
left join lateral (
  select max(((regexp_match(st.admission_number, '([0-9]+)$'))[1])::bigint) as max_suffix
  from public.schoolpro_students st
  where st.school_id = schools.id
    and st.admission_number ~ '[0-9]+$'
    and length((regexp_match(st.admission_number, '([0-9]+)$'))[1]) < 18
) numbers on true
on conflict (school_id) do update
  set next_sequence = greatest(
        public.schoolpro_admission_number_settings.next_sequence,
        excluded.next_sequence
      ),
      updated_at = now();

-- A manual/imported number must also bootstrap a missing settings row.
-- The aggregate includes all existing records, not just the triggering row,
-- so a late update cannot initialise the sequence behind older students.
create or replace function private.sync_schoolpro_admission_number_sequence()
returns trigger
language plpgsql
security definer
set search_path=''
as $function$
declare
  v_max_suffix bigint := 0;
begin
  if new.school_id is null then
    return new;
  end if;

  select coalesce(max(((regexp_match(st.admission_number, '([0-9]+)$'))[1])::bigint), 0)
    into v_max_suffix
  from public.schoolpro_students st
  where st.school_id = new.school_id
    and st.admission_number ~ '[0-9]+$'
    and length((regexp_match(st.admission_number, '([0-9]+)$'))[1]) < 18;

  insert into public.schoolpro_admission_number_settings
    (school_id, number_template, sequence_width, next_sequence, updated_at)
  values
    (new.school_id, '{PREFIX}/{YYYY}/{SEQ}', 4, greatest(v_max_suffix + 1, 1), now())
  on conflict (school_id) do update
    set next_sequence = greatest(
          public.schoolpro_admission_number_settings.next_sequence,
          excluded.next_sequence
        ),
        updated_at = now();

  return new;
end;
$function$;

revoke all on function private.sync_schoolpro_admission_number_sequence()
  from public, anon, authenticated;

drop trigger if exists schoolpro_sync_admission_number_sequence
  on public.schoolpro_students;
create trigger schoolpro_sync_admission_number_sequence
after insert or update of school_id, admission_number
on public.schoolpro_students
for each row
execute function private.sync_schoolpro_admission_number_sequence();

commit;
