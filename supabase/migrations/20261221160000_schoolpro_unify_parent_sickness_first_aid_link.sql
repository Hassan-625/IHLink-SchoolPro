-- Keep parent illness reporting in the dedicated sickness workflow, which already
-- notifies school clinic/leadership and maintains its own review audit trail.
-- Move the First Aid Register relationship to that workflow and remove the
-- temporary duplicate sickness category/link from general parent concerns.

drop trigger if exists schoolpro_parent_concern_first_aid_link_guard on public.schoolpro_parent_concerns;
alter table public.schoolpro_parent_concerns
  drop constraint if exists schoolpro_parent_concerns_first_aid_record_fkey;
alter table public.schoolpro_parent_concerns
  drop column if exists first_aid_record_id;
drop function if exists private.schoolpro_validate_parent_concern_first_aid_link();

alter table public.schoolpro_parent_concerns
  drop constraint if exists schoolpro_parent_concerns_category_check;
alter table public.schoolpro_parent_concerns
  add constraint schoolpro_parent_concerns_category_check
  check (category in ('academic','attendance','bullying','safety','behaviour','wellbeing','transport','other'));

create unique index if not exists schoolpro_first_aid_school_id_unique
  on public.schoolpro_first_aid_records (school_id, id);

alter table public.schoolpro_parent_sickness_reports
  add column if not exists first_aid_record_id uuid;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.schoolpro_parent_sickness_reports'::regclass
      and conname = 'schoolpro_parent_sickness_first_aid_record_fkey'
  ) then
    alter table public.schoolpro_parent_sickness_reports
      add constraint schoolpro_parent_sickness_first_aid_record_fkey
      foreign key (school_id, first_aid_record_id)
      references public.schoolpro_first_aid_records (school_id, id)
      on delete restrict;
  end if;
end $$;

create or replace function private.schoolpro_validate_parent_sickness_first_aid_link()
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

revoke all on function private.schoolpro_validate_parent_sickness_first_aid_link() from public, anon, authenticated;

drop trigger if exists schoolpro_parent_sickness_first_aid_link_guard on public.schoolpro_parent_sickness_reports;
create trigger schoolpro_parent_sickness_first_aid_link_guard
before insert or update of school_id, student_id, first_aid_record_id
on public.schoolpro_parent_sickness_reports
for each row execute function private.schoolpro_validate_parent_sickness_first_aid_link();

create or replace function public.schoolpro_link_parent_sickness_first_aid(
  p_report uuid,
  p_first_aid_record uuid
)
returns uuid
language plpgsql
security definer
set search_path to ''
as $$
declare
  v_report public.schoolpro_parent_sickness_reports;
  v_student uuid;
begin
  if auth.uid() is null or not coalesce(private.is_active_account(), false) then
    raise exception 'An active signed-in school account is required';
  end if;

  select * into v_report
  from public.schoolpro_parent_sickness_reports
  where id = p_report
  for update;

  if not found then
    raise exception 'Sickness report not found';
  end if;

  if not private.schoolpro_first_aid_manager(v_report.school_id) then
    raise exception 'Authorised clinic manager access is required';
  end if;

  if p_first_aid_record is not null then
    select r.student_id into v_student
    from public.schoolpro_first_aid_records r
    where r.school_id = v_report.school_id
      and r.id = p_first_aid_record
      and r.person_type = 'student';

    if not found or v_student is distinct from v_report.student_id then
      raise exception 'The First Aid Register record must belong to the same student and school';
    end if;
  end if;

  update public.schoolpro_parent_sickness_reports
  set first_aid_record_id = p_first_aid_record,
      updated_at = now()
  where id = p_report;

  insert into public.schoolpro_sickness_report_audit
    (school_id, sickness_report_id, actor_user_id, action, previous_status, new_status, details)
  values
    (v_report.school_id, v_report.id, auth.uid(),
     case when p_first_aid_record is null then 'first_aid_unlinked' else 'first_aid_linked' end,
     v_report.status, v_report.status,
     jsonb_build_object('first_aid_record_id', p_first_aid_record));

  return p_report;
end;
$$;

revoke all on function public.schoolpro_link_parent_sickness_first_aid(uuid, uuid) from public, anon;
grant execute on function public.schoolpro_link_parent_sickness_first_aid(uuid, uuid) to authenticated;
