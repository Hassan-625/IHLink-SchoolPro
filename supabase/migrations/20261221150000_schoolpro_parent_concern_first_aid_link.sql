-- Link a parent sickness notification to an existing First Aid Register record.
-- Clinical data remains protected by the First Aid Register RLS policies.

create unique index if not exists schoolpro_first_aid_school_id_unique
  on public.schoolpro_first_aid_records (school_id, id);

alter table public.schoolpro_parent_concerns
  add column if not exists first_aid_record_id uuid;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.schoolpro_parent_concerns'::regclass
      and conname = 'schoolpro_parent_concerns_first_aid_record_fkey'
  ) then
    alter table public.schoolpro_parent_concerns
      add constraint schoolpro_parent_concerns_first_aid_record_fkey
      foreign key (school_id, first_aid_record_id)
      references public.schoolpro_first_aid_records (school_id, id)
      on delete restrict;
  end if;
end $$;

create or replace function private.schoolpro_validate_parent_concern_first_aid_link()
returns trigger
language plpgsql
security definer
set search_path to ''
as $$
declare
  v_student uuid;
begin
  if tg_op = 'INSERT' then
    if new.first_aid_record_id is not null
       and not private.schoolpro_first_aid_manager(new.school_id) then
      raise exception 'Only authorised clinic managers may set the First Aid Register link.';
    end if;
  elsif new.first_aid_record_id is distinct from old.first_aid_record_id
        and not private.schoolpro_first_aid_manager(new.school_id) then
    raise exception 'Only authorised clinic managers may change the First Aid Register link.';
  end if;

  if new.first_aid_record_id is not null then
    if new.category <> 'sickness' then
      raise exception 'Only sickness notifications may link to a First Aid Register record.';
    end if;

    select r.student_id into v_student
    from public.schoolpro_first_aid_records r
    where r.school_id = new.school_id
      and r.id = new.first_aid_record_id
      and r.person_type = 'student';

    if not found or v_student is distinct from new.student_id then
      raise exception 'The First Aid Register record must belong to the same student and school.';
    end if;
  end if;
  return new;
end;
$$;

revoke all on function private.schoolpro_validate_parent_concern_first_aid_link() from public, anon, authenticated;

drop trigger if exists schoolpro_parent_concern_first_aid_link_guard on public.schoolpro_parent_concerns;
create trigger schoolpro_parent_concern_first_aid_link_guard
before insert or update of school_id, student_id, category, first_aid_record_id
on public.schoolpro_parent_concerns
for each row execute function private.schoolpro_validate_parent_concern_first_aid_link();
