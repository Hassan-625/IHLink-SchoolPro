-- Notify authorised school health and leadership staff when a parent submits a sickness report.
create or replace function private.schoolpro_notify_parent_sickness_report()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
begin
  insert into public.schoolpro_notifications (
    school_id, user_id, title, message, kind, href, event_key
  )
  select
    new.school_id,
    recipients.user_id,
    case when new.severity = 'urgent'
      then 'Urgent parent sickness alert'
      else 'New parent sickness report'
    end,
    'A parent submitted a ' || new.severity ||
      ' sickness report. Open Clinic & Sickness Reports to review the details.',
    'parent_sickness',
    '/schoolpro/sickness-reports',
    'parent-sickness-submitted:' || new.id::text
  from (
    select sc.owner_id as user_id
    from public.schoolpro_schools sc
    where sc.id = new.school_id and sc.owner_id is not null
    union
    select m.user_id
    from public.schoolpro_members m
    where m.school_id = new.school_id
      and m.status = 'active'
      and m.user_id is not null
      and m.role::text in (
        'proprietor', 'administrator', 'vice_principal', 'head_teacher', 'nurse'
      )
  ) recipients
  on conflict (school_id, user_id, event_key)
    where event_key is not null
    do nothing;

  return new;
end;
$function$;

revoke all on function private.schoolpro_notify_parent_sickness_report()
  from public, anon, authenticated;

drop trigger if exists schoolpro_notify_parent_sickness_report
  on public.schoolpro_parent_sickness_reports;

create trigger schoolpro_notify_parent_sickness_report
after insert on public.schoolpro_parent_sickness_reports
for each row
execute function private.schoolpro_notify_parent_sickness_report();
