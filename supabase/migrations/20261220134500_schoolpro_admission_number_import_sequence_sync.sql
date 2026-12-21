begin;

-- Keep a configured school's next serial ahead of numbers entered manually or
-- introduced by either the single-student or bulk-import workflows.
create or replace function private.sync_schoolpro_admission_number_sequence()
returns trigger
language plpgsql
security definer
set search_path=''
as $function$
declare
  v_digits text;
begin
  if new.school_id is null or new.admission_number is null
     or new.admission_number !~ '[0-9]+$' then
    return new;
  end if;

  v_digits := (regexp_match(new.admission_number, '([0-9]+)$'))[1];
  if v_digits is null or length(v_digits) >= 18 then
    return new;
  end if;

  update public.schoolpro_admission_number_settings
     set next_sequence = greatest(next_sequence, v_digits::bigint + 1),
         updated_at = now()
   where school_id = new.school_id;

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

-- Repair any gap created by manual or imported numbers before this trigger
-- existed, without moving a sequence backwards.
update public.schoolpro_admission_number_settings settings
   set next_sequence = greatest(
         settings.next_sequence,
         imported.max_suffix + 1
       ),
       updated_at = now()
  from (
    select school_id,
           max(((regexp_match(admission_number, '([0-9]+)$'))[1])::bigint) as max_suffix
      from public.schoolpro_students
     where admission_number ~ '[0-9]+$'
       and length((regexp_match(admission_number, '([0-9]+)$'))[1]) < 18
     group by school_id
  ) imported
 where imported.school_id = settings.school_id;

commit;
