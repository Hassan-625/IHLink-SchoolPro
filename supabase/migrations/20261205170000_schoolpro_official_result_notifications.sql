-- Notify a student and active guardians only when every subject result for the
-- student's term/session is both published and locked. The event key makes the
-- fan-out idempotent per official publication cycle and recipient.
alter table public.schoolpro_notifications
  add column if not exists event_key text;

create unique index if not exists schoolpro_notifications_publication_event_uidx
  on public.schoolpro_notifications (school_id, user_id, event_key)
  where event_key is not null;

create or replace function private.notify_schoolpro_official_result()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
declare
  publication_key text;
begin
  if new.status::text <> 'published' or new.locked is distinct from true then
    return new;
  end if;

  -- Do not announce a term while any subject result for this student remains
  -- draft, under review, approved-but-unpublished, or unlocked.
  if exists (
    select 1
    from public.schoolpro_results r
    where r.school_id = new.school_id
      and r.student_id = new.student_id
      and r.term = new.term
      and r.session = new.session
      and (r.status::text <> 'published' or r.locked is distinct from true)
  ) then
    return new;
  end if;

  -- A later correction/republication receives a new publication timestamp.
  publication_key := concat(
    'result-published:',
    new.student_id::text, ':',
    new.session, ':',
    new.term, ':',
    coalesce(new.published_at, new.updated_at, now())::text
  );

  insert into public.schoolpro_notifications (
    school_id, user_id, title, message, kind, href, event_key
  )
  select
    new.school_id,
    recipients.user_id,
    'Result published',
    'The ' || new.term || ' result for the ' || new.session ||
      ' session is now available.',
    'result_published',
    '/schoolpro/report-card?student=' || new.student_id::text ||
      '&term=' || replace(new.term, ' ', '%20') ||
      '&session=' || replace(new.session, ' ', '%20'),
    publication_key
  from (
    select s.user_id
    from public.schoolpro_students s
    where s.id = new.student_id
      and s.school_id = new.school_id
      and s.user_id is not null
    union
    select g.guardian_user_id
    from public.schoolpro_guardian_links g
    where g.school_id = new.school_id
      and g.student_id = new.student_id
      and g.status = 'active'
      and g.guardian_user_id is not null
  ) recipients
  on conflict (school_id, user_id, event_key)
    where event_key is not null
    do nothing;

  return new;
end;
$function$;

revoke all on function private.notify_schoolpro_official_result() from public, anon, authenticated;

drop trigger if exists schoolpro_notify_official_result on public.schoolpro_results;
create trigger schoolpro_notify_official_result
  after update of status, locked on public.schoolpro_results
  for each row
  when (
    new.status::text = 'published'
    and new.locked is true
    and (
      old.status::text is distinct from 'published'
      or old.locked is distinct from true
    )
  )
  execute function private.notify_schoolpro_official_result();
